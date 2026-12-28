/**
 * ADR-0001..0007 Hardened Reference Resolver:
 * Power-of-Two Specificity + Mid-Flow Named Checkpoints + Scoped Failure Attribution
 */

import type {
  BindingExecutionContext,
  ExecutionPosture,
  IntentBinding,
  IntentContract,
  IntentInterceptor,
  RuntimeTraits,
  TraitPredicate,
  TransportKind,
} from './contracts.ts';

export const AXIS_WEIGHTS = {
  flag: 32,
  brand: 16,
  platform: 8,
  locale: 4,
  tier: 2,
  viewport: 1,
} as const;

const SETUP_TRANSPORT_PRIORITY: Record<TransportKind, number> = {
  seed: 3,
  api: 2,
  ui: 1,
};

const TARGET_TRANSPORT_PRIORITY: Record<TransportKind, number> = {
  ui: 3,
  api: 2,
  seed: 1,
};

export class IcmAttributionError extends Error {
  readonly source: 'binding' | 'interceptor';
  readonly componentId: string;
  readonly phase: string;
  readonly matchedTraits: TraitPredicate;

  constructor(params: {
    source: 'binding' | 'interceptor';
    componentId: string;
    phase: string;
    matchedTraits: TraitPredicate;
    cause: unknown;
  }) {
    const msg = params.cause instanceof Error ? params.cause.message : String(params.cause);
    super(
      `[ICM ${params.source.toUpperCase()} FAULT] ${params.componentId} during "${params.phase}" (traits=${JSON.stringify(params.matchedTraits)}): ${msg}`,
      { cause: params.cause },
    );
    this.name = 'IcmAttributionError';
    this.source = params.source;
    this.componentId = params.componentId;
    this.phase = params.phase;
    this.matchedTraits = params.matchedTraits;
  }
}

export interface ScoredMatch<T> {
  readonly item: T;
  readonly matchedKeys: number;
  readonly axisWeight: number;
  readonly transportPriority: number;
}

export function matchesPredicate(predicate: TraitPredicate, active: RuntimeTraits): {
  compatible: boolean;
  matchedKeys: number;
  axisWeight: number;
} {
  let matchedKeys = 0;
  let axisWeight = 0;

  if (predicate.brand !== undefined) {
    if (predicate.brand !== active.brand) return { compatible: false, matchedKeys: 0, axisWeight: 0 };
    matchedKeys += 1;
    axisWeight += AXIS_WEIGHTS.brand;
  }

  if (predicate.platform !== undefined) {
    if (predicate.platform !== active.platform) {
      return { compatible: false, matchedKeys: 0, axisWeight: 0 };
    }
    matchedKeys += 1;
    axisWeight += AXIS_WEIGHTS.platform;
  }

  if (predicate.locale !== undefined) {
    if (predicate.locale !== active.locale) return { compatible: false, matchedKeys: 0, axisWeight: 0 };
    matchedKeys += 1;
    axisWeight += AXIS_WEIGHTS.locale;
  }

  if (predicate.tier !== undefined) {
    if (predicate.tier !== active.tier) return { compatible: false, matchedKeys: 0, axisWeight: 0 };
    matchedKeys += 1;
    axisWeight += AXIS_WEIGHTS.tier;
  }

  if (predicate.viewport !== undefined) {
    if (predicate.viewport !== active.viewport) return { compatible: false, matchedKeys: 0, axisWeight: 0 };
    matchedKeys += 1;
    axisWeight += AXIS_WEIGHTS.viewport;
  }

  if (predicate.flags && predicate.flags.length > 0) {
    const activeSet = new Set(active.flags ?? []);
    for (const requiredFlag of predicate.flags) {
      if (!activeSet.has(requiredFlag)) {
        return { compatible: false, matchedKeys: 0, axisWeight: 0 };
      }
      matchedKeys += 1;
      axisWeight += AXIS_WEIGHTS.flag;
    }
  }

  return { compatible: true, matchedKeys, axisWeight };
}

export class IcmRegistry<TDriver = unknown> {
  private readonly bindings: Array<IntentBinding<any, any, TDriver>> = [];
  private readonly interceptors: Array<IntentInterceptor<any, any, TDriver>> = [];

  getRegisteredBindings(): ReadonlyArray<IntentBinding<any, any, TDriver>> {
    return this.bindings;
  }

  register<TInput, TOutput>(binding: IntentBinding<TInput, TOutput, TDriver>): this {
    const duplicate = this.bindings.find(
      (b) =>
        b.intent.name === binding.intent.name &&
        b.transport === binding.transport &&
        JSON.stringify(this.normalizePredicate(b.traits)) ===
          JSON.stringify(this.normalizePredicate(binding.traits)),
    );
    if (duplicate) {
      throw new Error(
        `Ambiguous ICM binding: duplicate coordinates for intent "${binding.intent.name}" on transport "${binding.transport}".`,
      );
    }
    this.bindings.push(binding);
    return this;
  }

  registerInterceptor<TInput, TOutput>(
    interceptor: IntentInterceptor<TInput, TOutput, TDriver>,
  ): this {
    this.interceptors.push(interceptor);
    return this;
  }

  supports<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    traits: RuntimeTraits,
    allowedTransports?: ReadonlyArray<TransportKind>,
  ): boolean {
    return this.resolveCandidates(intent, traits, 'TARGET', allowedTransports).length > 0;
  }

  resolve<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    traits: RuntimeTraits,
    posture: ExecutionPosture,
    lockedTransport?: TransportKind,
  ): IntentBinding<TInput, TOutput, TDriver> {
    const allowed: ReadonlyArray<TransportKind> | undefined = lockedTransport
      ? [lockedTransport]
      : posture === 'TARGET'
        ? ['ui']
        : undefined;

    const candidates = this.resolveCandidates(intent, traits, posture, allowed);
    if (candidates.length === 0) {
      throw new Error(
        `No compatible ICM binding for intent "${intent.name}" [posture=${posture}] under traits ${JSON.stringify(traits)}.`,
      );
    }
    return candidates[0].item;
  }

  async execute<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    baseCtx: Omit<BindingExecutionContext<TDriver>, 'checkpoint' | 'shardNamespace'> & {
      readonly shardNamespace?: string;
    },
    input: TInput,
    lockedTransport?: TransportKind,
  ): Promise<{
    output: TOutput;
    transportUsed: TransportKind;
    winningBinding: IntentBinding<TInput, TOutput, TDriver>;
    checkpointsVisited: ReadonlyArray<string>;
    boundContext: BindingExecutionContext<TDriver>;
  }> {
    const primary = this.resolve(intent, baseCtx.traits, baseCtx.posture, lockedTransport);
    const matchingInterceptors = this.resolveInterceptors(intent, baseCtx.traits, primary.transport);
    const checkpointsVisited: string[] = [];

    const ctx: BindingExecutionContext<TDriver> = {
      traits: baseCtx.traits,
      posture: baseCtx.posture,
      shardNamespace: baseCtx.shardNamespace ?? 'worker-0',
      driver: baseCtx.driver,
      checkpoint: async (checkpointName: string) => {
        checkpointsVisited.push(checkpointName);
        for (const ic of matchingInterceptors) {
          const hook = ic.checkpoints?.[checkpointName];
          if (hook) {
            try {
              await hook(ctx, input);
            } catch (cause) {
              throw new IcmAttributionError({
                source: 'interceptor',
                componentId: ic.id,
                phase: `checkpoint:${checkpointName}`,
                matchedTraits: ic.traits,
                cause,
              });
            }
          }
        }
      },
    };

    for (const ic of matchingInterceptors) {
      if (ic.before) {
        try {
          await ic.before(ctx, input);
        } catch (cause) {
          throw new IcmAttributionError({
            source: 'interceptor',
            componentId: ic.id,
            phase: 'before',
            matchedTraits: ic.traits,
            cause,
          });
        }
      }
    }

    let output: TOutput;
    try {
      output = await primary.execute(ctx, input);
    } catch (cause) {
      if (cause instanceof IcmAttributionError) throw cause;
      throw new IcmAttributionError({
        source: 'binding',
        componentId: primary.id ?? `${intent.name}[${primary.transport}]`,
        phase: 'execute',
        matchedTraits: primary.traits,
        cause,
      });
    }

    for (const ic of matchingInterceptors) {
      if (ic.after) {
        try {
          const modified = await ic.after(ctx, input, output);
          if (modified !== undefined) output = modified;
        } catch (cause) {
          throw new IcmAttributionError({
            source: 'interceptor',
            componentId: ic.id,
            phase: 'after',
            matchedTraits: ic.traits,
            cause,
          });
        }
      }
    }

    if (ctx.posture === 'SETUP' && primary.transport !== 'ui' && primary.syncBarrier) {
      await primary.syncBarrier(ctx, output);
    }

    return {
      output,
      transportUsed: primary.transport,
      winningBinding: primary,
      checkpointsVisited,
      boundContext: ctx,
    };
  }

  private resolveInterceptors<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    traits: RuntimeTraits,
    activeTransport: TransportKind,
  ): Array<IntentInterceptor<TInput, TOutput, TDriver>> {
    const scored: Array<{ ic: IntentInterceptor<TInput, TOutput, TDriver>; weight: number }> = [];
    for (const ic of this.interceptors) {
      if (ic.intent.name !== intent.name) continue;
      if (ic.transport && ic.transport !== activeTransport) continue;
      const m = matchesPredicate(ic.traits, traits);
      if (!m.compatible) continue;
      scored.push({ ic, weight: m.axisWeight });
    }
    scored.sort((a, b) => a.weight - b.weight);
    return scored.map((s) => s.ic);
  }

  private resolveCandidates<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    traits: RuntimeTraits,
    posture: ExecutionPosture,
    allowedTransports?: ReadonlyArray<TransportKind>,
  ): Array<ScoredMatch<IntentBinding<TInput, TOutput, TDriver>>> {
    const priorityTable = posture === 'SETUP' ? SETUP_TRANSPORT_PRIORITY : TARGET_TRANSPORT_PRIORITY;
    const matches: Array<ScoredMatch<IntentBinding<TInput, TOutput, TDriver>>> = [];

    for (const binding of this.bindings) {
      if (binding.intent.name !== intent.name) continue;
      if (allowedTransports && !allowedTransports.includes(binding.transport)) continue;

      const score = matchesPredicate(binding.traits, traits);
      if (!score.compatible) continue;

      matches.push({
        item: binding,
        matchedKeys: score.matchedKeys,
        axisWeight: score.axisWeight,
        transportPriority: priorityTable[binding.transport],
      });
    }

    matches.sort((a, b) => {
      if (posture === 'SETUP' && b.transportPriority !== a.transportPriority) {
        return b.transportPriority - a.transportPriority;
      }
      if (b.matchedKeys !== a.matchedKeys) return b.matchedKeys - a.matchedKeys;
      if (b.axisWeight !== a.axisWeight) return b.axisWeight - a.axisWeight;
      return b.transportPriority - a.transportPriority;
    });

    return matches;
  }

  private normalizePredicate(p: TraitPredicate): Record<string, unknown> {
    return {
      brand: p.brand ?? null,
      platform: p.platform ?? null,
      locale: p.locale ?? null,
      viewport: p.viewport ?? null,
      tier: p.tier ?? null,
      flags: p.flags ? [...p.flags].sort() : null,
    };
  }
}
