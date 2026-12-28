import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  defineIntent,
  okOutcome,
  rejectedOutcome,
  type DomainOracle,
  type DomainOutcome,
} from './contracts.ts';
import { IcmAttributionError, IcmRegistry } from './resolver.ts';
import {
  classifyProtocolExchange,
  HealVerifyLockCoordinator,
  IcmSession,
  PatchSecurityError,
  PreconditionViolationError,
  validateDeclarativePatch,
} from './runtime.ts';
import {
  diagnoseMatrix,
  projectIntentsToMcpTools,
  wrapLegacyPageObject,
} from './doctor.ts';

const Authenticate = defineIntent<{ user: string }, { token: string }>({
  name: 'Authenticate',
  description: 'Authenticates customer session',
  postconditions: ['Authenticated'],
});

const PopulateCart = defineIntent<{ sku: string }, { cartId: string }>({
  name: 'PopulateCart',
  description: 'Creates cart with SKU',
  preconditions: ['Authenticated'],
  postconditions: ['CartPopulated'],
});

const SubmitOrder = defineIntent<
  { cartId: string; cardMode: 'valid' | 'expired' },
  DomainOutcome<{ orderId: string }, 'CARD_EXPIRED' | 'FRAUD_BLOCK'>
>({
  name: 'SubmitOrder',
  description: 'Submits checkout payment',
  preconditions: ['Authenticated', 'CartPopulated'],
  postconditions: ['OrderConfirmed'],
  invalidates: ['CartPopulated'],
});

describe('ICM Hardening Suite (ADR-0005, ADR-0006, ADR-0007)', () => {
  const webBrandBDe = {
    brand: 'brand-b',
    platform: 'web' as const,
    locale: 'de-DE',
    viewport: 'desktop' as const,
  };

  it('enforces active StateLedger preconditions and invalidates consumed state tags', async () => {
    const registry = new IcmRegistry<null>();
    registry
      .register({
        intent: Authenticate,
        transport: 'api',
        traits: {},
        async execute(_ctx, input) {
          return { token: `tok-${input.user}` };
        },
      })
      .register({
        intent: PopulateCart,
        transport: 'api',
        traits: {},
        async execute(_ctx, input) {
          return { cartId: `cart-${input.sku}` };
        },
      })
      .register({
        intent: SubmitOrder,
        transport: 'ui',
        traits: {},
        async execute(_ctx, input) {
          return okOutcome({ orderId: `ord-${input.cartId}` });
        },
      });

    const session = new IcmSession(registry, webBrandBDe, null, 'worker-7');

    // Out-of-order call fails at millisecond 0 with PreconditionViolationError
    await assert.rejects(
      () => session.setup(PopulateCart, { sku: 'SKU-1' }),
      PreconditionViolationError,
    );

    await session.setup(Authenticate, { user: 'alice' });
    const cart = await session.setup(PopulateCart, { sku: 'SKU-1' });
    assert.deepEqual(session.getActiveStates(), ['Authenticated', 'CartPopulated']);

    await session.target(SubmitOrder, { cartId: cart.cartId, cardMode: 'valid' });
    // CartPopulated was invalidated; OrderConfirmed was added
    assert.deepEqual(session.getActiveStates(), ['Authenticated', 'OrderConfirmed']);
  });

  it('models negative rejection flows without try/catch and unwinds LIFO Saga compensations', async () => {
    const compensationLog: string[] = [];
    const registry = new IcmRegistry<null>();

    registry
      .register({
        intent: Authenticate,
        transport: 'api',
        traits: {},
        async execute(ctx, input) {
          return { token: `${ctx.shardNamespace}:${input.user}` };
        },
        async compensate(_ctx, out) {
          compensationLog.push(`revoke:${out.token}`);
        },
      })
      .register({
        intent: PopulateCart,
        transport: 'api',
        traits: {},
        async execute(ctx, input) {
          return { cartId: `${ctx.shardNamespace}:${input.sku}` };
        },
        async compensate(_ctx, out) {
          compensationLog.push(`release-cart:${out.cartId}`);
        },
      })
      .register({
        intent: SubmitOrder,
        transport: 'ui',
        traits: {},
        async execute(_ctx, input) {
          if (input.cardMode === 'expired') {
            return rejectedOutcome('CARD_EXPIRED', 'Card expired 01/25');
          }
          return okOutcome({ orderId: 'ord-1' });
        },
      });

    const session = new IcmSession(registry, webBrandBDe, null, 'shard-3');
    await session.setup(Authenticate, { user: 'bob' });
    const cart = await session.setup(PopulateCart, { sku: 'PRO-9' });

    const rejectionEv = await session.targetExpectRejection(SubmitOrder, {
      cartId: cart.cartId,
      cardMode: 'expired',
    });

    assert.equal(rejectionEv.output.code, 'CARD_EXPIRED');
    // Happy-path OrderConfirmed must NOT enter StateLedger on rejection
    assert.equal(session.getActiveStates().includes('OrderConfirmed'), false);

    // LIFO Saga teardown reverses setup order: release-cart FIRST, revoke-token SECOND
    const { compensationErrors } = await session.teardown();
    assert.equal(compensationErrors.length, 0);
    assert.deepEqual(compensationLog, [
      'release-cart:shard-3:PRO-9',
      'revoke:shard-3:bob',
    ]);
  });

  it('executes named mid-flow checkpoints and attributes interceptor faults accurately', async () => {
    const trace: string[] = [];
    const registry = new IcmRegistry<null>();

    registry.register({
      id: 'brand-b-wizard',
      intent: Authenticate,
      transport: 'ui',
      traits: { brand: 'brand-b' },
      async execute(ctx) {
        trace.push('step-1-credentials');
        await ctx.checkpoint('mfa-regulatory-step');
        trace.push('step-3-finalize');
        return { token: 'ok' };
      },
    });

    registry.registerInterceptor({
      id: 'de-bafin-2fa-interceptor',
      intent: Authenticate,
      transport: 'ui',
      traits: { locale: 'de-DE' },
      checkpoints: {
        'mfa-regulatory-step': async () => {
          trace.push('step-2-de-2fa');
          throw new Error('TAN OTP service 503');
        },
      },
    });

    const session = new IcmSession(registry, webBrandBDe, null);
    await assert.rejects(
      () => session.target(Authenticate, { user: 'hans' }),
      (err: unknown) => {
        assert.ok(err instanceof IcmAttributionError);
        assert.equal(err.source, 'interceptor');
        assert.equal(err.componentId, 'de-bafin-2fa-interceptor');
        assert.equal(err.phase, 'checkpoint:mfa-regulatory-step');
        return true;
      },
    );
    assert.deepEqual(trace, ['step-1-credentials', 'step-2-de-2fa']);
  });

  it('blocks prompt-injection RCE in patches, deduplicates Tier-2 storms, and rolls back on Oracle failure', async () => {
    // 1. Prompt-injection RCE payload rejected
    assert.throws(
      () =>
        validateDeclarativePatch({
          schemaVersion: 1,
          facet: 'CheckoutFacet',
          slot: 'payBtn',
          traits: {},
          locator: {
            strategy: 'testId',
            value: 'btn"); eval("process.exit(1)',
          },
        }),
      PatchSecurityError,
    );

    // 2. 20 concurrent parallel workers coalesce onto 1 single Tier-2 resolution call
    const coordinator = new HealVerifyLockCoordinator();
    let llmInvocations = 0;
    const workers = Array.from({ length: 20 }, () =>
      coordinator.resolveDeduplicated(
        { facet: 'CheckoutFacet', slot: 'payBtn', structuralHash: 'xxh3_99a1bc' },
        async () => {
          llmInvocations += 1;
          await new Promise((r) => setTimeout(r, 5));
          return {
            locator: { strategy: 'role', value: 'button', name: 'Pay Now', exact: true },
            matchCount: 1,
          };
        },
      ),
    );
    const resolved = await Promise.all(workers);
    assert.equal(llmInvocations, 1);
    assert.equal(resolved.length, 20);

    // 3. Heal-Verify-Lock: tentative patch staged during execution is rolled back if Oracle fails,
    //    and promoted only if Oracle passes
    let sessionRef!: IcmSession<null>;
    const registry = new IcmRegistry<null>().register({
      intent: Authenticate,
      transport: 'ui',
      traits: {},
      async execute() {
        sessionRef.stageTentativePatch({
          schemaVersion: 1,
          facet: 'AuthFacet',
          slot: 'loginBtn',
          traits: { brand: 'brand-b' },
          locator: { strategy: 'testId', value: 'login-submit-v2' },
        });
        return { token: 't1' };
      },
    });

    const failingOracle: DomainOracle<{ token: string }, null> = {
      name: 'FailingAuthOracle',
      async verify() {
        throw new Error('Causal POST /login returned 500');
      },
    };

    const passingOracle: DomainOracle<{ token: string }, null> = {
      name: 'PassingAuthOracle',
      async verify(ev) {
        assert.equal(ev.output.token, 't1');
      },
    };

    const session = new IcmSession(registry, webBrandBDe, null, 'w1', coordinator);
    sessionRef = session;

    // Attempt 1: Oracle fails -> tentative patch MUST NOT be committed!
    const ev1 = await session.target(Authenticate, { user: 'u1' });
    await assert.rejects(() => session.verify(failingOracle, ev1));
    assert.equal(coordinator.getCommittedPatches().length, 0);

    // Attempt 2: Oracle passes (even after attaching causal envelope signals) -> tentative patch IS promoted!
    const ev2 = await session.target(Authenticate, { user: 'u1' });
    session.attachEvidenceSignals(ev2, [], []);
    await session.verify(passingOracle, ev2);
    assert.equal(coordinator.getCommittedPatches().length, 1);
    assert.equal(coordinator.getCommittedPatches()[0].locator.value, 'login-submit-v2');
  });

  it('classifies GraphQL HTTP-200-with-errors as protocol faults and filters analytics noise', () => {
    const ignored = classifyProtocolExchange({
      method: 'POST',
      url: 'https://shop.example/analytics/ping',
      status: 200,
    });
    assert.equal(ignored, null);

    const gqlFault = classifyProtocolExchange({
      method: 'POST',
      url: 'https://shop.example/graphql',
      status: 200,
      requestBody: { operationName: 'PlaceOrderMutation' },
      responseBody: {
        data: null,
        errors: [{ message: 'Tax engine timeout', extensions: { code: 'TAX_UNAVAILABLE' } }],
      },
      traceId: 'trace-abc-123',
    });

    assert.ok(gqlFault);
    assert.equal(gqlFault.operationName, 'PlaceOrderMutation');
    assert.equal(gqlFault.semanticOk, false);
    assert.equal(gqlFault.errorCode, 'TAX_UNAVAILABLE');
  });

  it('runs static matrix completeness doctor, MCP projection, and Strangler-Fig POM wrapper', async () => {
    class LegacyLoginPage {
      async signIn(user: string) {
        return { token: `legacy-${user}` };
      }
    }

    const registry = new IcmRegistry<null>()
      .register(
        wrapLegacyPageObject({
          intent: Authenticate,
          traits: { brand: 'brand-a' },
          createPage: () => new LegacyLoginPage(),
          invoke: (po, input) => po.signIn(input.user),
        }),
      )
      .register({
        id: 'dead-retired-brand-z',
        intent: Authenticate,
        transport: 'ui',
        traits: { brand: 'retired-brand-z' },
        async execute() {
          return { token: 'z' };
        },
      });

    const report = diagnoseMatrix(
      registry,
      [
        { brand: 'brand-a', platform: 'web', locale: 'en-US', viewport: 'desktop' },
        { brand: 'brand-b', platform: 'ios', locale: 'de-DE', viewport: 'mobile' },
      ],
      [Authenticate],
    );

    assert.equal(report.healthy, false);
    assert.equal(report.missingTargets.length, 1);
    assert.equal(report.missingTargets[0].cell.brand, 'brand-b');
    assert.equal(report.unreachableUiBindings.length, 1);
    assert.equal(report.unreachableUiBindings[0].id, 'dead-retired-brand-z');

    const mcpTools = projectIntentsToMcpTools([PopulateCart]);
    assert.equal(mcpTools.length, 2);
    assert.equal(mcpTools[0].name, 'icm_setup_PopulateCart');
    assert.ok(mcpTools[0].description.includes('Authenticated'));
  });
});
