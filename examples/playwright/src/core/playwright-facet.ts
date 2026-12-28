/**
 * Playwright UI Adapter Primitives: Stateless Facets, Semantic Slots,
 * and Tier-2 Anti-Bug-Masking Guardrail Contracts.
 */

import type { ExecutionPosture, SemanticSlotContract } from './contracts.ts';

/**
 * Structural subset of Playwright's Page & Locator interfaces so core
 * architecture contracts remain type-safe without coupling to a fixed version.
 */
export interface PwLocatorLike {
  click(options?: { timeout?: number }): Promise<void>;
  fill(value: string, options?: { timeout?: number }): Promise<void>;
  check(options?: { timeout?: number }): Promise<void>;
  innerText(options?: { timeout?: number }): Promise<string>;
  isVisible(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  ariaSnapshot(): Promise<string>;
}

export interface PwPageLike {
  getByTestId(testId: string): PwLocatorLike;
  getByRole(role: string, options?: { name?: string | RegExp }): PwLocatorLike;
  getByLabel(text: string | RegExp): PwLocatorLike;
  locator(selector: string): PwLocatorLike;
  addLocatorHandler(locator: PwLocatorLike, handler: () => Promise<void>): Promise<void>;
}

export interface SemanticSlot<TPage = PwPageLike, TLocator = PwLocatorLike> {
  readonly locate: (page: TPage) => TLocator;
  readonly contract: SemanticSlotContract;
}

export function slot<TPage = PwPageLike, TLocator = PwLocatorLike>(
  definition: SemanticSlot<TPage, TLocator>,
): SemanticSlot<TPage, TLocator> {
  return definition;
}

export type ResolvedSlots<TSlots extends Record<string, SemanticSlot<any, any>>> = {
  readonly [K in keyof TSlots]: ReturnType<TSlots[K]['locate']>;
};

export interface Tier2DriftResolution {
  readonly status: 'RESOLVED_DRIFT' | 'PRODUCT_DEFECT_SUSPECTED';
  readonly reason: string;
  readonly patchedSelector?: string;
}

/**
 * Pluggable Tier-2 Agentic Resolver interface (ADR-0002).
 * Implementations inspect Playwright's compact YAML `ariaSnapshot()`
 * and MUST return PRODUCT_DEFECT_SUSPECTED when a TARGET slot is missing or disabled.
 */
export interface Tier2SlotResolver {
  resolveDrift(params: {
    readonly facetName: string;
    readonly slotName: string;
    readonly posture: ExecutionPosture;
    readonly contract: SemanticSlotContract;
    readonly ariaSnapshotYaml: string;
  }): Promise<Tier2DriftResolution>;
}

export function defineFacet<
  TSlots extends Record<string, SemanticSlot<PwPageLike, PwLocatorLike>>,
  TActions extends Record<string, (ui: ResolvedSlots<TSlots>, ...args: any[]) => Promise<any>>,
>(spec: {
  readonly name: string;
  readonly slots: TSlots;
  readonly actions: TActions;
}) {
  return {
    name: spec.name,
    slots: spec.slots,
    bind(page: PwPageLike): {
      [K in keyof TActions]: TActions[K] extends (
        ui: ResolvedSlots<TSlots>,
        ...args: infer P
      ) => infer R
        ? (...args: P) => R
        : never;
    } {
      const resolvedUi = {} as Record<string, PwLocatorLike>;
      for (const [key, slotDef] of Object.entries(spec.slots)) {
        resolvedUi[key] = slotDef.locate(page);
      }

      const boundActions = {} as Record<string, (...args: unknown[]) => unknown>;
      for (const [actionName, fn] of Object.entries(spec.actions)) {
        boundActions[actionName] = (...args: unknown[]) =>
          fn(resolvedUi as ResolvedSlots<TSlots>, ...args);
      }

      return boundActions as any;
    },
  };
}
