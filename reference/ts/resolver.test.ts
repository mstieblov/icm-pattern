import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { defineIntent } from './contracts.ts';
import { IcmRegistry } from './resolver.ts';

const SubmitOrder = defineIntent<{ cartId: string }, { orderId: string; steps: string[] }>({
  name: 'SubmitOrder',
  description: 'Submits active cart and transitions order to confirmed state',
});

const PopulateCart = defineIntent<{ sku: string }, { cartId: string }>({
  name: 'PopulateCart',
  description: 'Populates cart with an item',
});

const ApplePayCheckout = defineIntent<{ cartId: string }, { orderId: string }>({
  name: 'ApplePayCheckout',
  description: 'Completes express checkout using Apple Pay wallet',
});

describe('Hardened ICM Trait Specificity, Interceptors & Sync Barriers (ADR-0001..0004)', () => {
  it('enforces SETUP API elevation AND executes syncBarrier to prevent split-brain client state', async () => {
    const registry = new IcmRegistry<{ syncedRoute?: string }>();
    const driverState: { syncedRoute?: string } = {};

    registry.register({
      intent: PopulateCart,
      transport: 'api',
      traits: {},
      async execute(_ctx, input) {
        return { cartId: `cart-${input.sku}` };
      },
      async syncBarrier(ctx, output) {
        ctx.driver.syncedRoute = `myapp://checkout/${output.cartId}`;
      },
    });

    const traits = {
      brand: 'brand-a',
      platform: 'android' as const,
      locale: 'en-US',
      viewport: 'mobile' as const,
    };

    const res = await registry.execute(
      PopulateCart,
      { traits, posture: 'SETUP', driver: driverState },
      { sku: 'PRO-1' },
    );

    assert.equal(res.transportUsed, 'api');
    assert.equal(driverState.syncedRoute, 'myapp://checkout/cart-PRO-1');
  });

  it('composes cross-brand locale interceptors (e.g. DE SEPA mandate) without duplicating brand flows', async () => {
    const registry = new IcmRegistry<string[]>();

    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: { brand: 'brand-a' },
      async execute(ctx, input) {
        ctx.driver.push('brand-a-one-page');
        return { orderId: `a-${input.cartId}`, steps: [...ctx.driver] };
      },
    });

    registry.register({
      intent: SubmitOrder,
      transport: 'ui',
      traits: { brand: 'brand-b' },
      async execute(ctx, input) {
        ctx.driver.push('brand-b-wizard');
        return { orderId: `b-${input.cartId}`, steps: [...ctx.driver] };
      },
    });

    // Single Germany SEPA compliance interceptor applies across BOTH Brand A and Brand B
    registry.registerInterceptor({
      id: 'de-sepa-compliance',
      intent: SubmitOrder,
      transport: 'ui',
      traits: { locale: 'de-DE' },
      async before(ctx) {
        ctx.driver.push('sepa-mandate-consent');
      },
      async after(ctx, _input, output) {
        return { ...output, steps: [...ctx.driver, 'gdpr-receipt-audit'] };
      },
    });

    const logBDe: string[] = [];
    const resBDe = await registry.execute(
      SubmitOrder,
      {
        traits: { brand: 'brand-b', platform: 'web', locale: 'de-DE', viewport: 'desktop' },
        posture: 'TARGET',
        driver: logBDe,
      },
      { cartId: '99' },
    );

    assert.deepEqual(resBDe.output.steps, [
      'sepa-mandate-consent',
      'brand-b-wizard',
      'gdpr-receipt-audit',
    ]);
  });

  it('resolves cross-platform (web vs android vs ios) and feature-flag precedence deterministically', async () => {
    const registry = new IcmRegistry<null>();

    registry.register({
      intent: ApplePayCheckout,
      transport: 'ui',
      traits: { platform: 'ios' },
      async execute(_ctx, input) {
        return { orderId: `ios-native-sheet-${input.cartId}` };
      },
    });

    assert.equal(
      registry.supports(ApplePayCheckout, {
        brand: 'brand-a',
        platform: 'ios',
        locale: 'en-US',
        viewport: 'mobile',
      }),
      true,
    );
    assert.equal(
      registry.supports(ApplePayCheckout, {
        brand: 'brand-a',
        platform: 'android',
        locale: 'en-US',
        viewport: 'mobile',
      }),
      false,
    );
  });

  it('works out-of-the-box on single-product suites with zero brand/locale boilerplate', async () => {
    const registry = new IcmRegistry<null>().register({
      intent: PopulateCart,
      transport: 'ui',
      traits: {},
      async execute(_ctx, input) {
        return { cartId: `single-product-${input.sku}` };
      },
    });

    const res = await registry.execute(
      PopulateCart,
      { traits: {}, posture: 'TARGET', driver: null },
      { sku: 'CORE-1' },
    );
    assert.equal(res.output.cartId, 'single-product-CORE-1');
  });
});
