/**
 * Intent Contract Model (ICM) — Core Framework-Agnostic Type Contracts
 */

export type TransportKind = 'seed' | 'api' | 'ui';

export type ExecutionPosture = 'SETUP' | 'TARGET';

export interface RuntimeTraits {
  readonly brand: string;
  readonly locale: string;
  readonly viewport: 'desktop' | 'mobile' | 'tablet';
  readonly tier?: 'guest' | 'member' | 'vip';
  readonly flags?: ReadonlyArray<string>;
}

export interface TraitPredicate {
  readonly brand?: string;
  readonly locale?: string;
  readonly viewport?: RuntimeTraits['viewport'];
  readonly tier?: RuntimeTraits['tier'];
  readonly flags?: ReadonlyArray<string>;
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
  readonly causalEndpointPattern?: RegExp;
  /** Phantom type carriers for strict compile-time inference */
  readonly __types?: { input: TInput; output: TOutput };
}

export function defineIntent<TInput, TOutput>(
  spec: Omit<IntentContract<TInput, TOutput>, '__types'>,
): IntentContract<TInput, TOutput> {
  return spec;
}

/**
 * Guardrail metadata attached to every interactive UI slot (ADR-0002).
 */
export interface SemanticSlotContract {
  readonly role: string;
  readonly intent: string;
  readonly mustBeEnabled?: boolean;
}

export interface CausalProtocolRecord {
  readonly method: string;
  readonly url: string;
  readonly status: number;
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
  readonly durationMs: number;
}

export interface BindingExecutionContext<TDriverContext = unknown> {
  readonly traits: RuntimeTraits;
  readonly posture: ExecutionPosture;
  readonly driver: TDriverContext;
}

export interface IntentBinding<TInput, TOutput, TDriverContext = unknown> {
  readonly intent: IntentContract<TInput, TOutput>;
  readonly transport: TransportKind;
  readonly traits: TraitPredicate;
  execute(ctx: BindingExecutionContext<TDriverContext>, input: TInput): Promise<TOutput>;
}

export interface DomainOracle<TOutput, TDriverContext = unknown> {
  readonly name: string;
  verify(
    evidence: TransitionEvidence<TOutput>,
    ctx: { readonly traits: RuntimeTraits; readonly driver: TDriverContext },
  ): Promise<void>;
}
