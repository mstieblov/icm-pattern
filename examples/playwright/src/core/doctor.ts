/**
 * ADR-0007 Static Tooling & Ecosystem Multipliers:
 * - `diagnoseMatrix`: Boot-time matrix completeness & dead-binding analyzer (`icm doctor`)
 * - `projectIntentsToMcpTools`: Auto-projects IntentContracts into MCP tool schemas
 * - `wrapLegacyPageObject`: Strangler-Fig POM -> ICM incremental migration bridge
 */

import type {
  IntentBinding,
  IntentContract,
  RuntimeTraits,
  TraitPredicate,
} from './contracts.ts';
import type { IcmRegistry } from './resolver.ts';

export interface MatrixDiagnosticReport {
  readonly healthy: boolean;
  readonly missingTargets: ReadonlyArray<{
    readonly intent: string;
    readonly cell: RuntimeTraits;
  }>;
  readonly unreachableUiBindings: ReadonlyArray<{
    readonly id: string;
    readonly intent: string;
    readonly traits: TraitPredicate;
  }>;
}

/**
 * Boot-time verification across `TargetMatrix × RequiredIntents` before launching browsers/devices.
 */
export function diagnoseMatrix<TDriver>(
  registry: IcmRegistry<TDriver>,
  matrixCells: ReadonlyArray<RuntimeTraits>,
  requiredIntents: ReadonlyArray<IntentContract<any, any>>,
): MatrixDiagnosticReport {
  const missingTargets: Array<{ intent: string; cell: RuntimeTraits }> = [];
  const winningSet = new Set<IntentBinding<any, any, TDriver>>();

  for (const cell of matrixCells) {
    for (const intent of requiredIntents) {
      if (!registry.supports(intent, cell, ['ui'])) {
        missingTargets.push({ intent: intent.name, cell });
      } else {
        const winner = registry.resolve(intent, cell, 'TARGET', 'ui');
        winningSet.add(winner);
      }
    }
  }

  const requiredNames = new Set(requiredIntents.map((i) => i.name));
  const unreachableUiBindings = registry
    .getRegisteredBindings()
    .filter((b) => b.transport === 'ui' && requiredNames.has(b.intent.name) && !winningSet.has(b))
    .map((b) => ({
      id: b.id ?? `${b.intent.name}[ui]`,
      intent: b.intent.name,
      traits: b.traits,
    }));

  return {
    healthy: missingTargets.length === 0 && unreachableUiBindings.length === 0,
    missingTargets,
    unreachableUiBindings,
  };
}

export interface McpToolDescriptor {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

/**
 * Projects registered IntentContracts directly into Model Context Protocol (MCP) tools.
 */
export function projectIntentsToMcpTools(
  intents: ReadonlyArray<IntentContract<any, any>>,
): ReadonlyArray<McpToolDescriptor> {
  const tools: McpToolDescriptor[] = [];

  for (const intent of intents) {
    const pre = intent.preconditions?.length
      ? ` Requires state: [${intent.preconditions.join(', ')}].`
      : '';
    const post = intent.postconditions?.length
      ? ` Establishes state: [${intent.postconditions.join(', ')}].`
      : '';
    const schema = intent.inputSchema ?? { type: 'object', additionalProperties: true };

    tools.push({
      name: `icm_setup_${intent.name}`,
      description: `[SETUP / Fast-Transport] ${intent.description}.${pre}${post}`,
      inputSchema: schema,
    });
    tools.push({
      name: `icm_target_${intent.name}`,
      description: `[TARGET / Strict-UI + Anti-Masking] ${intent.description}.${pre}${post}`,
      inputSchema: schema,
    });
  }

  return tools;
}

/**
 * Strangler-Fig Migration Adapter: wraps an existing legacy Page Object method
 * as a transitional `transport: 'ui'` ICM Binding so suites migrate one Intent at a time.
 */
export function wrapLegacyPageObject<TInput, TOutput, TDriver, TPageObject>(params: {
  readonly id?: string;
  readonly intent: IntentContract<TInput, TOutput>;
  readonly traits?: TraitPredicate;
  readonly createPage: (driver: TDriver) => TPageObject;
  readonly invoke: (pageObject: TPageObject, input: TInput) => Promise<TOutput>;
}): IntentBinding<TInput, TOutput, TDriver> {
  return {
    id: params.id ?? `legacy-pom:${params.intent.name}`,
    intent: params.intent,
    transport: 'ui',
    traits: params.traits ?? {},
    async execute(ctx, input) {
      const po = params.createPage(ctx.driver);
      return params.invoke(po, input);
    },
  };
}
