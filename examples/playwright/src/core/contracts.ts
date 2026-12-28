/**
 * Intent Contract Model (ICM) — Hardened Core Type Contracts (ADR-0001..0007)
 */

export type TransportKind = 'seed' | 'api' | 'ui';

export type PlatformKind = 'web' | 'android' | 'ios';

export type ExecutionPosture = 'SETUP' | 'TARGET';

export interface RuntimeTraits {
  readonly brand?: string;
  readonly platform?: PlatformKind;
  readonly locale?: string;
  readonly viewport?: 'desktop' | 'mobile' | 'tablet';
  readonly tier?: 'guest' | 'member' | 'vip';
  readonly flags?: ReadonlyArray<string>;
}

export interface TraitPredicate {
  readonly brand?: string;
  readonly platform?: PlatformKind;
  readonly locale?: string;
  readonly viewport?: RuntimeTraits['viewport'];
  readonly tier?: RuntimeTraits['tier'];
  readonly flags?: ReadonlyArray<string>;
}

/**
 * ADR-0005 Discriminated Domain Outcome for clean negative/rejection testing without try/catch.
 */
export type DomainOutcome<TOk, TRej = string> =
  | { readonly status: 'ok'; readonly value: TOk }
  | { readonly status: 'rejected'; readonly code: TRej; readonly message?: string };

export function okOutcome<TOk, TRej = never>(value: TOk): DomainOutcome<TOk, TRej> {
  return { status: 'ok', value };
}

export function rejectedOutcome<TOk = never, TRej = string>(
  code: TRej,
  message?: string,
): DomainOutcome<TOk, TRej> {
  return { status: 'rejected', code, message };
}

/**
 * Pure declarative domain state transition schema.
 * Doubles as an agent/MCP tool definition without exposing UI selectors.
 */
export interface IntentContract<TInput, TOutput> {
  readonly name: string;
  readonly description: string;
  readonly preconditions?: ReadonlyArray<string>;
  readonly postconditions?: ReadonlyArray<string>;
  readonly invalidates?: ReadonlyArray<string>;
  readonly inputSchema?: Record<string, unknown>;
  readonly causalEndpointPattern?: RegExp;
  readonly __types?: { input: TInput; output: TOutput };
}

export function defineIntent<TInput, TOutput>(
  spec: Omit<IntentContract<TInput, TOutput>, '__types'>,
): IntentContract<TInput, TOutput> {
  return spec;
}

/**
 * Bounded spatial discovery policy for virtualized mobile lists (ADR-0004).
 */
export interface SpatialScrollPolicy {
  readonly direction: 'down' | 'up' | 'left' | 'right';
  readonly maxSwipes: number;
  readonly containerHint?: string;
}

export interface SemanticSlotContract {
  readonly role: string;
  readonly intent: string;
  readonly mustBeEnabled?: boolean;
  readonly scrollPolicy?: SpatialScrollPolicy;
}

/**
 * ADR-0006 Allowlisted Declarative Locator AST (Zero executable code emission).
 */
export type SafeLocatorStrategy = 'testId' | 'role' | 'label' | 'id';

export interface LocatorDescriptorAst {
  readonly strategy: SafeLocatorStrategy;
  readonly value: string;
  readonly name?: string;
  readonly exact?: boolean;
}

export interface DeclarativeSlotPatch {
  readonly schemaVersion: 1;
  readonly facet: string;
  readonly slot: string;
  readonly traits: TraitPredicate;
  readonly locator: LocatorDescriptorAst;
}

/**
 * ADR-0007 Multiplexed Causal Protocol Record (REST + GraphQL 200-with-errors aware).
 */
export interface CausalProtocolRecord {
  readonly method: string;
  readonly url: string;
  readonly status: number;
  readonly operationName?: string;
  readonly semanticOk: boolean;
  readonly errorCode?: string;
  readonly traceId?: string;
  readonly body?: unknown;
}

export interface TransitionEvidence<TOutput> {
  readonly intentName: string;
  readonly posture: ExecutionPosture;
  readonly transportUsed: TransportKind;
  readonly output: TOutput;
  readonly causalRequests: ReadonlyArray<CausalProtocolRecord>;
  readonly consoleFaults: ReadonlyArray<string>;
  readonly checkpointsVisited: ReadonlyArray<string>;
  readonly durationMs: number;
}

export interface BindingExecutionContext<TDriverContext = unknown> {
  readonly traits: RuntimeTraits;
  readonly posture: ExecutionPosture;
  readonly shardNamespace: string;
  readonly driver: TDriverContext;
  /**
   * ADR-0007 Mid-flow named yield point allowing regional/trait interceptors
   * to inject steps inside multi-step wizards with exact failure attribution.
   */
  checkpoint(name: string): Promise<void>;
}

export interface IntentBinding<TInput, TOutput, TDriverContext = unknown> {
  readonly id?: string;
  readonly intent: IntentContract<TInput, TOutput>;
  readonly transport: TransportKind;
  readonly traits: TraitPredicate;
  execute(ctx: BindingExecutionContext<TDriverContext>, input: TInput): Promise<TOutput>;
  syncBarrier?(ctx: BindingExecutionContext<TDriverContext>, output: TOutput): Promise<void>;
  /**
   * ADR-0005 LIFO Saga rollback compensation executed automatically on test teardown/failure.
   */
  compensate?(ctx: BindingExecutionContext<TDriverContext>, output: TOutput): Promise<void>;
}

export interface IntentInterceptor<TInput, TOutput, TDriverContext = unknown> {
  readonly id: string;
  readonly intent: IntentContract<TInput, TOutput>;
  readonly transport?: TransportKind;
  readonly traits: TraitPredicate;
  readonly checkpoints?: Readonly<
    Record<string, (ctx: BindingExecutionContext<TDriverContext>, input: TInput) => Promise<void>>
  >;
  before?(ctx: BindingExecutionContext<TDriverContext>, input: TInput): Promise<void>;
  after?(
    ctx: BindingExecutionContext<TDriverContext>,
    input: TInput,
    output: TOutput,
  ): Promise<TOutput | void>;
}

export interface DomainOracle<TOutput, TDriverContext = unknown> {
  readonly name: string;
  verify(
    evidence: TransitionEvidence<TOutput>,
    ctx: { readonly traits: RuntimeTraits; readonly driver: TDriverContext },
  ): Promise<void>;
}
