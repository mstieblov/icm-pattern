import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { defineIntent } from './contracts.ts';
import { IcmRegistry } from './resolver.ts';

const SubmitOrder = defineIntent<{ cartId: string }, { orderId: string; flowUsed: string }>({
  name: 'SubmitOrder',
  description: 'Submits active cart and transitions order to confirmed state',
  preconditions: ['CartPopulated'],
  postconditions: ['OrderConfirmed'],
});

const ApplePayCheckout = defineIntent<{ cartId: string }, { orderId: string }>({
  name: 'ApplePayCheckout',
  description: 'Completes express checkout using Apple Pay wallet',
});

describe('ICM N-Dimensional Trait Specificity Resolver (ADR-0001)', () => {
  function buildRegistry() {
    const registry = new IcmRegistry<null>();

    // Fast API shortcut for SETUP mode
    registry.register({
      intent: SubmitOrder,
      transport: 'api',
      traits: {},
      async execute(_ctx, input) {
        return { orderId: `api-${input.cartId}`, flowUsed: 'api-shortcut' };
      },
    });

    // Fallback UI binding (e.g. Brand A 1-page checkout)
    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: {},
      async execute(_ctx, input) {
        return { orderId: `ui-default-${input.cartId}`, flowUsed: 'one-page-ui' };
      },
    });

    // Brand B 3-step wizard override
    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: { brand: 'brand-b' },
      async execute(_ctx, input) {
        return { orderId: `ui-b-${input.cartId}`, flowUsed: 'brand-b-wizard' };
      },
    });

    // Brand B + Germany SEPA KYC regulatory override (2 matched coordinates)
    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: { brand: 'brand-b', locale: 'de-DE' },
      async execute(_ctx, input) {
        return { orderId: `ui-b-de-${input.cartId}`, flowUsed: 'brand-b-wizard+sepa-kyc' };
      },
    });

    // Feature-flag override ties on key count (2 keys) against [brand-b + de-DE] -> flag weight (16) wins
    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: { brand: 'brand-b', flags: ['checkout_v3'] },
      async execute(_ctx, input) {
        return { orderId: `ui-b-v3-${input.cartId}`, flowUsed: 'brand-b-checkout-v3-experiment' };
      },
    });

    // Brand-specific capability (only enabled on brand-a mobile)
    registry.register({
      intent: ApplePayCheckout,
      transport: 'ui',
      traits: { brand: 'brand-a', viewport: 'mobile' },
      async execute(_ctx, input) {
        return { orderId: `ap-${input.cartId}` };
      },
    });

    return registry;
  }

  it('elevates fastest transport (API over UI) automatically in SETUP posture', async () => {
    const registry = buildRegistry();
    const traits = { brand: 'brand-b', locale: 'de-DE', viewport: 'desktop' as const };

    const winning = registry.resolve(SubmitOrder, traits, 'SETUP');
    const res = await winning.execute({ traits, posture: 'SETUP', driver: null }, { cartId: 'c1' });

    assert.equal(winning.transport, 'api');
    assert.equal(res.flowUsed, 'api-shortcut');
  });

  it('locks to UI transport and selects highest N-D trait specificity in TARGET posture', async () => {
    const registry = buildRegistry();

    const brandA = { brand: 'brand-a', locale: 'en-US', viewport: 'desktop' as const };
    const brandBUs = { brand: 'brand-b', locale: 'en-US', viewport: 'desktop' as const };
    const brandBDe = { brand: 'brand-b', locale: 'de-DE', viewport: 'mobile' as const };

    const resA = await registry
      .resolve(SubmitOrder, brandA, 'TARGET')
      .execute({ traits: brandA, posture: 'TARGET', driver: null }, { cartId: '1' });
    const resBUs = await registry
      .resolve(SubmitOrder, brandBUs, 'TARGET')
      .execute({ traits: brandBUs, posture: 'TARGET', driver: null }, { cartId: '2' });
    const resBDe = await registry
      .resolve(SubmitOrder, brandBDe, 'TARGET')
      .execute({ traits: brandBDe, posture: 'TARGET', driver: null }, { cartId: '3' });

    assert.equal(resA.flowUsed, 'one-page-ui');
    assert.equal(resBUs.flowUsed, 'brand-b-wizard');
    assert.equal(resBDe.flowUsed, 'brand-b-wizard+sepa-kyc');
  });

  it('breaks equal-key-count ties deterministically via axis precedence weights (flag > locale)', async () => {
    const registry = buildRegistry();
    const experimentTraits = {
      brand: 'brand-b',
      locale: 'de-DE',
      viewport: 'desktop' as const,
      flags: ['checkout_v3'],
    };

    const winning = registry.resolve(SubmitOrder, experimentTraits, 'TARGET');
    const res = await winning.execute(
      { traits: experimentTraits, posture: 'TARGET', driver: null },
      { cartId: '4' },
    );

    assert.equal(res.flowUsed, 'brand-b-checkout-v3-experiment');
  });

  it('discovers brand/viewport capability support dynamically without static skip tags', () => {
    const registry = buildRegistry();

    assert.equal(
      registry.supports(ApplePayCheckout, { brand: 'brand-a', locale: 'en-US', viewport: 'mobile' }),
      true,
    );
    assert.equal(
      registry.supports(ApplePayCheckout, { brand: 'brand-b', locale: 'de-DE', viewport: 'mobile' }),
      false,
    );
  });

  it('rejects ambiguous duplicate coordinate registrations at boot time', () => {
    const registry = buildRegistry();

    assert.throws(
      () =>
        registry.register({
          intent: SubmitOrder,
          transport: 'ui',
          traits: { brand: 'brand-b', locale: 'de-DE' },
          async execute() {
            return { orderId: 'dup', flowUsed: 'dup' };
          },
        }),
      /Ambiguous ICM binding/,
    );
  });
});
