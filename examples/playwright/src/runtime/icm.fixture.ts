import { test as base, type Response } from '@playwright/test';
import type {
  CausalProtocolRecord,
  DomainOracle,
  DomainOutcome,
  IntentContract,
  RuntimeTraits,
  TransitionEvidence,
} from '../../../../reference/ts/contracts.ts';
import {
  classifyProtocolExchange,
  HealVerifyLockCoordinator,
  IcmSession,
} from '../../../../reference/ts/runtime.ts';
import { registerAmbientGuards } from '../platform/ambient.ts';
import type { PlaywrightDriverHandle } from '../platform/driver.ts';
import { createIcmRegistry } from './registry.ts';

export interface PlaywrightIcmClient {
  setup<TIn, TOut>(intent: IntentContract<TIn, TOut>, input: TIn): Promise<TOut>;
  target<TIn, TOut>(
    intent: IntentContract<TIn, TOut>,
    input: TIn,
  ): Promise<TransitionEvidence<TOut>>;
  targetExpectRejection<TIn, TOk, TRej>(
    intent: IntentContract<TIn, DomainOutcome<TOk, TRej>>,
    input: TIn,
  ): Promise<
    TransitionEvidence<{ readonly status: 'rejected'; readonly code: TRej; readonly message?: string }>
  >;
  verify<TOut>(
    oracle: DomainOracle<TOut, PlaywrightDriverHandle>,
    evidence: TransitionEvidence<TOut>,
  ): Promise<void>;
}

const workerCoordinator = new HealVerifyLockCoordinator();
const workerRegistry = createIcmRegistry();

async function runWithCausalEnvelope<T>(
  driver: PlaywrightDriverHandle,
  fn: () => Promise<T>,
): Promise<{ result: T; causalRequests: CausalProtocolRecord[]; consoleFaults: string[] }> {
  const causalRequests: CausalProtocolRecord[] = [];
  const consoleFaults: string[] = [];
  const pendingReads: Array<Promise<void>> = [];

  const onResponse = (response: Response) => {
    const req = response.request();
    pendingReads.push(
      (async () => {
        let requestBody: unknown;
        let responseBody: unknown;
        try {
          requestBody = req.postDataJSON();
        } catch {
          requestBody = undefined;
        }
        try {
          responseBody = await response.json();
        } catch {
          responseBody = undefined;
        }

        const classified = classifyProtocolExchange({
          method: req.method(),
          url: response.url(),
          status: response.status(),
          requestBody,
          responseBody,
          traceId: response.headers()['x-request-id'] ?? response.headers()['traceparent'],
        });
        if (classified) {
          causalRequests.push(classified);
        }
      })(),
    );
  };

  const onPageError = (err: Error) => consoleFaults.push(err.message);

  driver.page.on('response', onResponse);
  driver.page.on('pageerror', onPageError);
  try {
    const result = await fn();
    await Promise.allSettled(pendingReads);
    return { result, causalRequests, consoleFaults };
  } finally {
    driver.page.off('response', onResponse);
    driver.page.off('pageerror', onPageError);
  }
}

export const test = base.extend<{
  icmTraits: RuntimeTraits;
  icm: PlaywrightIcmClient;
}>({
  icmTraits: [{ platform: 'web', viewport: 'desktop' }, { option: true }],

  icm: async ({ page, request, baseURL, icmTraits }, use, testInfo) => {
    await registerAmbientGuards(page);

    const driver: PlaywrightDriverHandle = {
      page,
      request,
      baseURL: baseURL ?? 'http://localhost:3000',
    };
    const shardNamespace = `w${testInfo.workerIndex}-r${testInfo.repeatEachIndex}`;
    const session = new IcmSession(
      workerRegistry,
      icmTraits,
      driver,
      shardNamespace,
      workerCoordinator,
    );

    const client: PlaywrightIcmClient = {
      setup: (intent, input) => session.setup(intent, input),
      target: async (intent, input) => {
        const { result, causalRequests, consoleFaults } = await runWithCausalEnvelope(
          driver,
          () => session.target(intent, input),
        );
        // Preserves exact `result` object identity so Heal-Verify-Lock patch promotion stays intact
        return session.attachEvidenceSignals(result, causalRequests, consoleFaults);
      },
      targetExpectRejection: async (intent, input) => {
        const { result, causalRequests, consoleFaults } = await runWithCausalEnvelope(
          driver,
          () => session.targetExpectRejection(intent, input),
        );
        return session.attachEvidenceSignals(result, causalRequests, consoleFaults);
      },
      verify: (oracle, evidence) => session.verify(oracle, evidence),
    };

    try {
      await use(client);
    } finally {
      await session.teardown();
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach('icm-forensics.json', {
          body: JSON.stringify(session.exportFailureForensics(), null, 2),
          contentType: 'application/json',
        });
      }
    }
  },
});
