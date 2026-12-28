/**
 * ADR-0001 Reference Implementation:
 * CSS-Like N-Dimensional Trait Specificity Resolver
 */

import type {
  ExecutionPosture,
  IntentBinding,
  IntentContract,
  RuntimeTraits,
  TraitPredicate,
  TransportKind,
} from './contracts.ts';

const AXIS_WEIGHTS = {
  flag: 16,
  brand: 8,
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

export interface ScoredMatch<TInput, TOutput, TDriver> {
  readonly binding: IntentBinding<TInput, TOutput, TDriver>;
  readonly matchedKeys: number;
  readonly axisWeight: number;
  readonly transportPriority: number;
}

function matchesPredicate(predicate: TraitPredicate, active: RuntimeTraits): {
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
    return candidates[0].binding;
  }

  private resolveCandidates<TInput, TOutput>(
    intent: IntentContract<TInput, TOutput>,
    traits: RuntimeTraits,
    posture: ExecutionPosture,
    allowedTransports?: ReadonlyArray<TransportKind>,
  ): Array<ScoredMatch<TInput, TOutput, TDriver>> {
    const priorityTable = posture === 'SETUP' ? SETUP_TRANSPORT_PRIORITY : TARGET_TRANSPORT_PRIORITY;
    const matches: Array<ScoredMatch<TInput, TOutput, TDriver>> = [];

    for (const binding of this.bindings) {
      if (binding.intent.name !== intent.name) continue;
      if (allowedTransports && !allowedTransports.includes(binding.transport)) continue;

      const score = matchesPredicate(binding.traits, traits);
      if (!score.compatible) continue;

      matches.push({
        binding,
        matchedKeys: score.matchedKeys,
        axisWeight: score.axisWeight,
        transportPriority: priorityTable[binding.transport],
      });
    }

    matches.sort((a, b) => {
      // In SETUP mode, prefer faster transport (seed > api > ui) first, then trait specificity.
      // In TARGET mode, transport is locked (e.g., ui), so specificity governs directly.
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
      locale: p.locale ?? null,
      viewport: p.viewport ?? null,
      tier: p.tier ?? null,
      flags: p.flags ? [...p.flags].sort() : null,
    };
  }
}
