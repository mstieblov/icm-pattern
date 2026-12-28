import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createIcmRegistry } from '../src/runtime/registry.ts';
import { Authenticate } from '../src/domains/auth/auth.intents.ts';
import { AddToCart } from '../src/domains/catalog/catalog.intents.ts';
import { SubmitOrder } from '../src/domains/checkout/checkout.intents.ts';
import { IcmSession } from '../src/core/runtime.ts';
import type { PlaywrightDriverHandle } from '../src/platform/driver.ts';

function createFakePlaywrightDriver(events: string[]): PlaywrightDriverHandle {
  const makeLocator = (label: string) => ({
    async click() {
      events.push(`click:${label}`);
    },
    async fill(value: string) {
      events.push(`fill:${label}:${value}`);
    },
    async check() {
      events.push(`check:${label}`);
    },
    async innerText() {
      if (label.includes('order-confirmation-id')) return 'ORD-777';
      if (label.includes('order-confirmation-total')) return '$99.00';
      return '';
    },
    async isVisible() {
      return false;
    },
    async isEnabled() {
      return true;
    },
    async ariaSnapshot() {
      return '';
    },
    async getAttribute() {
      return null;
    },
  });

  const page = {
    async goto(url: string) {
      events.push(`goto:${url}`);
    },
    getByTestId: (id: string) => makeLocator(id),
    getByLabel: (label: string) => makeLocator(label),
    getByRole: (role: string) => makeLocator(role),
    locator: (sel: string) => makeLocator(sel),
    async addLocatorHandler() {},
    context: () => ({
      async addCookies() {
        events.push('cookies:seeded');
      },
    }),
  };

  const request = {
    async post(url: string) {
      events.push(`POST:${url}`);
      return {
        ok: () => true,
        status: () => 200,
        async json() {
          if (url.includes('/login')) return { userId: 'u1', token: 'tok-1' };
          return { cartId: 'cart-1', totalItems: 1 };
        },
      };
    },
    async delete(url: string) {
      events.push(`DELETE:${url}`);
    },
  };

  return {
    page: page as unknown as PlaywrightDriverHandle['page'],
    request: request as unknown as PlaywrightDriverHandle['request'],
    baseURL: 'https://shop.example',
  };
}

describe('Playwright feature flags & multi-condition composition', () => {
  it('runs default checkout cleanly with no flags or tier', async () => {
    const events: string[] = [];
    const session = new IcmSession(
      createIcmRegistry(),
      { platform: 'web', viewport: 'desktop' },
      createFakePlaywrightDriver(events),
    );
    await session.setup(Authenticate, { email: 'qa@example.com', password: 'pw' });
    const cart = await session.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });
    await session.target(SubmitOrder, { cartId: cart.cartId, cardToken: 'tok_valid' });

    assert.ok(events.includes('goto:/checkout'));
    assert.ok(events.includes('click:checkout-submit-btn'));
    assert.ok(!events.includes('check:terms-v2-consent-checkbox'));
    assert.ok(!events.includes('check:shipping-vip-priority-radio'));
  });

  it('composes express_checkout_v3 strategy + terms_v2 flag + vip tier without test changes', async () => {
    const events: string[] = [];
    const session = new IcmSession(
      createIcmRegistry(),
      {
        platform: 'web',
        viewport: 'desktop',
        tier: 'vip',
        flags: ['express_checkout_v3', 'terms_v2'],
      },
      createFakePlaywrightDriver(events),
    );
    await session.setup(Authenticate, { email: 'vip@example.com', password: 'pw' });
    const cart = await session.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });
    await session.target(SubmitOrder, { cartId: cart.cartId, cardToken: 'tok_valid' });

    assert.ok(events.includes('goto:/checkout/express'));
    assert.ok(events.includes('check:shipping-vip-priority-radio'));
    assert.ok(events.includes('check:terms-v2-consent-checkbox'));
    assert.ok(events.includes('click:express-v3-one-click-pay'));
  });
});
