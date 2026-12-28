/**
 * Hardened ICM Runtime Kernel (ADR-0005, ADR-0006, ADR-0007):
 * - Active StateLedger precondition enforcement & Discriminated Negative Outcomes
 * - LIFO Saga Compensation unwinding on teardown / mid-test failure
 * - Zero-Code Declarative Patch AST validation + Deduplicated Heal-Verify-Lock
 * - Multiplexed Protocol Classifier (GraphQL 200-with-errors & noise denylists)
 * - Zero-I/O In-RAM Flight Recorder
 */

import type {
  CausalProtocolRecord,
  DeclarativeSlotPatch,
  DomainOracle,
  DomainOutcome,
  ExecutionPosture,
  IntentContract,
  LocatorDescriptorAst,
  RuntimeTraits,
  SafeLocatorStrategy,
  TransitionEvidence,
} from './contracts.ts';
import type { IcmRegistry } from './resolver.ts';

const SAFE_STRATEGIES = new Set<SafeLocatorStrategy>(['testId', 'role', 'label', 'id']);
const UNSAFE_CODE_PATTERN = /[\r\n\0]|javascript:|<script|=>|\bfunction\b|\beval\s*\(/i;

const DEFAULT_NOISE_PATTERNS: ReadonlyArray<RegExp> = [
  /\/analytics\b/i,
  /\/telemetry\b/i,
  /\/sentry\b/i,
  /\/rum\b/i,
  /\/heartbeat\b/i,
];

export class PreconditionViolationError extends Error {
  readonly intentName: string;
  readonly missingPreconditions: ReadonlyArray<string>;

  constructor(intentName: string, missing: ReadonlyArray<string>, activeStates: ReadonlyArray<string>) {
    super(
      `PreconditionViolationError: Intent "${intentName}" requires [${missing.join(', ')}], active StateLedger=[${activeStates.join(', ')}].`,
    );
    this.name = 'PreconditionViolationError';
    this.intentName = intentName;
    this.missingPreconditions = missing;
  }
}

export class PatchSecurityError extends Error {
  constructor(reason: string) {
    super(`PatchSecurityError (ADR-0006): ${reason}`);
    this.name = 'PatchSecurityError';
  }
}

/**
 * ADR-0006 Zero-Code Declarative Locator AST Validator.
 * Rejects unknown strategies, control characters, or injected executable tokens.
 */
export function validateDeclarativePatch(patch: DeclarativeSlotPatch): DeclarativeSlotPatch {
  if (patch.schemaVersion !== 1) {
    throw new PatchSecurityError(`Unsupported patch schemaVersion "${String(patch.schemaVersion)}"`);
  }
  const loc = patch.locator;
  if (!SAFE_STRATEGIES.has(loc.strategy)) {
    throw new PatchSecurityError(`Disallowed locator strategy "${String(loc.strategy)}"`);
  }
  if (!loc.value || loc.value.trim().length === 0 || loc.value.length > 256) {
    throw new PatchSecurityError('Locator value must be non-empty and <= 256 chars');
  }
  if (UNSAFE_CODE_PATTERN.test(loc.value) || (loc.name && UNSAFE_CODE_PATTERN.test(loc.name))) {
    throw new PatchSecurityError('Rejected potentially unsafe code/control tokens in locator AST');
  }
  return patch;
}

/**
 * ADR-0006 Run-Scoped Deduplicated Tier-2 Coordinator + Transactional Heal-Verify-Lock.
 */
export class HealVerifyLockCoordinator {
  private readonly inflightAndCached = new Map<string, Promise<LocatorDescriptorAst>>();
  private readonly committedPatches: DeclarativeSlotPatch[] = [];

  async resolveDeduplicated(
    key: { facet: string; slot: string; structuralHash: string },
    resolverFn: () => Promise<{ locator: LocatorDescriptorAst; matchCount: number }>,
  ): Promise<LocatorDescriptorAst> {
    const cacheKey = `${key.facet}::${key.slot}::${key.structuralHash}`;
    let pending = this.inflightAndCached.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const candidate = await resolverFn();
        if (candidate.matchCount !== 1) {
          throw new Error(
            `HealVerifyLock cardinality violation for ${key.facet}.${key.slot}: expected 1 unique match, found ${candidate.matchCount}`,
          );
        }
        validateDeclarativePatch({
          schemaVersion: 1,
          facet: key.facet,
          slot: key.slot,
          traits: {},
          locator: candidate.locator,
        });
        return candidate.locator;
      })();
      this.inflightAndCached.set(cacheKey, pending);
    }
    return pending;
  }

  commitVerifiedPatch(patch: DeclarativeSlotPatch): void {
    this.committedPatches.push(validateDeclarativePatch(patch));
  }

  getCommittedPatches(): ReadonlyArray<DeclarativeSlotPatch> {
    return this.committedPatches;
  }
}

/**
 * ADR-0007 Multiplexed Protocol Classifier (REST + GraphQL 200-with-errors + Noise Filter).
 */
export function classifyProtocolExchange(raw: {
  readonly method: string;
  readonly url: string;
  readonly status: number;
  readonly requestBody?: unknown;
  readonly responseBody?: unknown;
  readonly traceId?: string;
  readonly noisePatterns?: ReadonlyArray<RegExp>;
}): CausalProtocolRecord | null {
  if (raw.method.toUpperCase() === 'OPTIONS') return null;
  const denylist = raw.noisePatterns ?? DEFAULT_NOISE_PATTERNS;
  if (denylist.some((rx) => rx.test(raw.url))) return null;

  let operationName: string | undefined;
  if (raw.requestBody && typeof raw.requestBody === 'object' && 'operationName' in raw.requestBody) {
    const op = (raw.requestBody as { operationName?: unknown }).operationName;
    if (typeof op === 'string') operationName = op;
  }

  let semanticOk = raw.status >= 200 && raw.status < 400;
  let errorCode: string | undefined;

  if (raw.responseBody && typeof raw.responseBody === 'object') {
    const bodyObj = raw.responseBody as Record<string, unknown>;
    // GraphQL HTTP 200 with top-level errors[]
    if (Array.isArray(bodyObj.errors) && bodyObj.errors.length > 0) {
      semanticOk = false;
      const firstErr = bodyObj.errors[0] as Record<string, unknown> | undefined;
      const ext = firstErr?.extensions as Record<string, unknown> | undefined;
      errorCode =
        (typeof ext?.code === 'string' ? ext.code : undefined) ??
        (typeof firstErr?.message === 'string' ? firstErr.message : 'GRAPHQL_ERROR');
    } else if (!semanticOk && typeof bodyObj.code === 'string') {
      errorCode = bodyObj.code;
    }
  }

  return {
    method: raw.method.toUpperCase(),
    url: raw.url,
    status: raw.status,
    operationName,
    semanticOk,
    errorCode,
    traceId: raw.traceId,
    body: raw.responseBody,
  };
}

export interface FlightRecordEntry {
  readonly seq: number;
  readonly intent: string;
  readonly posture: ExecutionPosture;
  readonly transport: string;
  readonly checkpoints: ReadonlyArray<string>;
  readonly stateLedgerAfter: ReadonlyArray<string>;
  readonly protocolFaults: ReadonlyArray<string>;
}

/**
 * Hardened Test-Scoped ICM Session implementing StateLedger, LIFO Saga Compensation,
 * Heal-Verify-Lock staging, Discriminated Outcomes, and Zero-I/O Flight Recording.
 */
export class IcmSession<TDriver = unknown> {
  private readonly stateLedger = new Set<string>();
  private readonly sagaStack: Array<() => Promise<void>> = [];
  private readonly flightLog: FlightRecordEntry[] = [];
  private readonly stagedPatches = new Map<TransitionEvidence<any>, DeclarativeSlotPatch[]>();
  private pendingPatchesForActiveStep: DeclarativeSlotPatch[] = [];
  private seq = 0;

  private readonly registry: IcmRegistry<TDriver>;
  private readonly traits: RuntimeTraits;
  private readonly driver: TDriver;
  private readonly shardNamespace: string;
  private readonly coordinator?: HealVerifyLockCoordinator;

  constructor(
    registry: IcmRegistry<TDriver>,
    traits: RuntimeTraits,
    driver: TDriver,
    shardNamespace = 'worker-0',
    coordinator?: HealVerifyLockCoordinator,
  ) {
    this.registry = registry;
    this.traits = traits;
    this.driver = driver;
    this.shardNamespace = shardNamespace;
    this.coordinator = coordinator;
  }

  getActiveStates(): ReadonlyArray<string> {
    return [...this.stateLedger];
  }

  /**
   * Called by Tier-2 slot recovery during an active step; staged tentatively until Oracle passes.
   */
  stageTentativePatch(patch: DeclarativeSlotPatch): void {
    this.pendingPatchesForActiveStep.push(validateDeclarativePatch(patch));
  }

  async setup<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    input: TInput,
  ): Promise<TOutput> {
    const ev = await this.dispatch(intent, 'SETUP', input, { applyPostconditions: true });
    return ev.output;
  }

  async target<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    input: TInput,
    capturedTraffic: ReadonlyArray<CausalProtocolRecord> = [],
    consoleFaults: ReadonlyArray<string> = [],
  ): Promise<TransitionEvidence<TOutput>> {
    return this.dispatch(
      intent,
      'TARGET',
      input,
      { applyPostconditions: true },
      capturedTraffic,
      consoleFaults,
    );
  }

  /**
   * ADR-0005 First-class negative/rejection flow execution without try/catch hacks.
   */
  async targetExpectRejection<TInput, TOk, TRej>(
    intent: IntentContract<TInput, DomainOutcome<TOk, TRej>>,
    input: TInput,
    capturedTraffic: ReadonlyArray<CausalProtocolRecord> = [],
    consoleFaults: ReadonlyArray<string> = [],
  ): Promise<TransitionEvidence<{ readonly status: 'rejected'; readonly code: TRej; readonly message?: string }>> {
    const ev = await this.dispatch(
      intent,
      'TARGET',
      input,
      { applyPostconditions: false },
      capturedTraffic,
      consoleFaults,
    );
    if (ev.output.status !== 'rejected') {
      throw new Error(
        `Expected domain rejection for "${intent.name}", but transition succeeded with status="ok".`,
      );
    }
    return ev as TransitionEvidence<{ readonly status: 'rejected'; readonly code: TRej; readonly message?: string }>;
  }

  /**
   * Attaches out-of-band causal envelope signals (e.g., Playwright network/console listeners)
   * without cloning the evidence object reference used by Heal-Verify-Lock patch staging.
   */
  attachEvidenceSignals<TOutput>(
    evidence: TransitionEvidence<TOutput>,
    causalRequests: ReadonlyArray<CausalProtocolRecord>,
    consoleFaults: ReadonlyArray<string>,
  ): TransitionEvidence<TOutput> {
    const target = evidence as {
      causalRequests: ReadonlyArray<CausalProtocolRecord>;
      consoleFaults: ReadonlyArray<string>;
    };
    target.causalRequests = causalRequests;
    target.consoleFaults = consoleFaults;

    const entry = this.flightLog.at(-1);
    if (entry && entry.intent === evidence.intentName) {
      (entry as { protocolFaults: ReadonlyArray<string> }).protocolFaults = causalRequests
        .filter((r) => !r.semanticOk)
        .map((r) => `${r.method} ${r.url} -> ${r.status} (${r.errorCode ?? 'ERR'})`);
    }

    return evidence;
  }

  /**
   * Runs DomainOracle and promotes tentative Tier-2 patches ONLY if verification succeeds (ADR-0006).
   */
  async verify<TOutput>(
    oracle: DomainOracle<TOutput, TDriver>,
    evidence: TransitionEvidence<TOutput>,
  ): Promise<void> {
    const tentative = this.stagedPatches.get(evidence) ?? [];
    this.stagedPatches.delete(evidence);
    try {
      await oracle.verify(evidence, { traits: this.traits, driver: this.driver });
      if (this.coordinator) {
        for (const p of tentative) {
          this.coordinator.commitVerifiedPatch(p);
        }
      }
    } catch (err) {
      // Heal-Verify-Lock rollback: tentative patches are dropped automatically on Oracle failure!
      throw err;
    }
  }

  /**
   * ADR-0005 LIFO Saga Teardown: unwinds all compensating actions in strict reverse order.
   */
  async teardown(): Promise<{ compensationErrors: ReadonlyArray<unknown> }> {
    const errors: unknown[] = [];
    while (this.sagaStack.length > 0) {
      const undo = this.sagaStack.pop()!;
      try {
        await undo();
      } catch (err) {
        errors.push(err);
      }
    }
    return { compensationErrors: errors };
  }

  /**
   * ADR-0007 Zero-I/O Flight Recorder dump (called only on failure).
   */
  exportFailureForensics(): {
    readonly shardNamespace: string;
    readonly traits: RuntimeTraits;
    readonly finalStateLedger: ReadonlyArray<string>;
    readonly timeline: ReadonlyArray<FlightRecordEntry>;
  } {
    return {
      shardNamespace: this.shardNamespace,
      traits: this.traits,
      finalStateLedger: [...this.stateLedger],
      timeline: [...this.flightLog],
    };
  }

  private async dispatch<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    posture: ExecutionPosture,
    input: TInput,
    opts: { applyPostconditions: boolean },
    capturedTraffic: ReadonlyArray<CausalProtocolRecord> = [],
    consoleFaults: ReadonlyArray<string> = [],
  ): Promise<TransitionEvidence<TOutput>> {
    const missing = (intent.preconditions ?? []).filter((tag) => !this.stateLedger.has(tag));
    if (missing.length > 0) {
      throw new PreconditionViolationError(intent.name, missing, [...this.stateLedger]);
    }

    this.pendingPatchesForActiveStep = [];
    const started = performance.now();

    let execResult: Awaited<ReturnType<IcmRegistry<TDriver>['execute']>>;
    try {
      execResult = await this.registry.execute(
        intent,
        {
          traits: this.traits,
          posture,
          shardNamespace: this.shardNamespace,
          driver: this.driver,
        },
        input,
      );
    } catch (err) {
      // Discard any tentative patches staged during a failed execution
      this.pendingPatchesForActiveStep = [];
      throw err;
    }

    const { output, transportUsed, winningBinding, checkpointsVisited, boundContext } = execResult;

    if (winningBinding.compensate) {
      const compensateFn = winningBinding.compensate.bind(winningBinding);
      this.sagaStack.push(() => compensateFn(boundContext, output));
    }

    const isDomainRejected =
      output !== null &&
      typeof output === 'object' &&
      'status' in output &&
      (output as { status?: unknown }).status === 'rejected';

    if (opts.applyPostconditions && !isDomainRejected) {
      for (const inv of intent.invalidates ?? []) {
        this.stateLedger.delete(inv);
      }
      for (const post of intent.postconditions ?? []) {
        this.stateLedger.add(post);
      }
    }

    const evidence: TransitionEvidence<TOutput> = {
      intentName: intent.name,
      posture,
      transportUsed,
      output,
      causalRequests: capturedTraffic,
      consoleFaults,
      checkpointsVisited,
      durationMs: performance.now() - started,
    };

    if (this.pendingPatchesForActiveStep.length > 0) {
      this.stagedPatches.set(evidence, [...this.pendingPatchesForActiveStep]);
      this.pendingPatchesForActiveStep = [];
    }

    this.seq += 1;
    this.flightLog.push({
      seq: this.seq,
      intent: intent.name,
      posture,
      transport: transportUsed,
      checkpoints: checkpointsVisited,
      stateLedgerAfter: [...this.stateLedger],
      protocolFaults: capturedTraffic
        .filter((r) => !r.semanticOk)
        .map((r) => `${r.method} ${r.url} -> ${r.status} (${r.errorCode ?? 'ERR'})`),
    });

    return evidence;
  }
}
