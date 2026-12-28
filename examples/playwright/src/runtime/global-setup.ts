import type { FullConfig } from '@playwright/test';
import type { RuntimeTraits } from '../../../../reference/ts/contracts.ts';
import { diagnoseMatrix } from '../../../../reference/ts/doctor.ts';
import { createIcmRegistry, requiredUiIntents } from './registry.ts';

/**
 * Boot-time Matrix Doctor (ADR-0007):
 * Fails CI immediately BEFORE launching any browser if any configured Playwright project
 * is missing a required UI binding or carries an unreachable/dead UI binding.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const registry = createIcmRegistry();
  const matrixCells: RuntimeTraits[] = config.projects.map(
    (p) => ((p.use as { icmTraits?: RuntimeTraits }).icmTraits ?? { platform: 'web' }),
  );

  const report = diagnoseMatrix(registry, matrixCells, requiredUiIntents);
  if (!report.healthy) {
    throw new Error(
      `ICM Matrix Doctor failed before launching browsers:\n${JSON.stringify(report, null, 2)}`,
    );
  }
}
