import type { APIRequestContext, Page } from '@playwright/test';
import type { IcmRegistry } from '../../../../../reference/ts/resolver.ts';
import { Authenticate, SignOut } from '../../intents/auth.intents.ts';
import { AddToCart } from '../../intents/catalog.intents.ts';

export interface PlaywrightDriverHandle {
  readonly page: Page;
  readonly request: APIRequestContext;
}

/**
 * Fast protocol bindings automatically preferred during `icm.setup()`.
 * Includes `syncBarrier` (preventing split-brain stale UI) and `compensate` (LIFO teardown).
 */
export function registerApiSetupBindings(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  registry.register({
    id: 'auth-api-setup',
    intent: Authenticate,
    transport: 'api',
    traits: {},
    async execute(ctx, input) {
      const resp = await ctx.driver.request.post('/api/auth/login', { data: input });
      if (!resp.ok()) {
        throw new Error(`API Authenticate failed: HTTP ${resp.status()}`);
      }
      return (await resp.json()) as { userId: string; token: string };
    },
    async syncBarrier(ctx, output) {
      // Hydrate session token into browser cookies before UI TARGET steps begin
      await ctx.driver.page.context().addCookies([
        { name: 'session', value: output.token, url: ctx.driver.page.url() || 'http://localhost:3000' },
      ]);
    },
    async compensate(ctx) {
      await ctx.driver.request.post('/api/auth/logout');
    },
  });

  registry.register({
    id: 'cart-api-setup',
    intent: AddToCart,
    transport: 'api',
    traits: {},
    async execute(ctx, input) {
      const resp = await ctx.driver.request.post('/api/cart/items', {
        data: { ...input, idempotencyKey: `${ctx.shardNamespace}-${input.sku}` },
      });
      if (!resp.ok()) {
        throw new Error(`API AddToCart failed: HTTP ${resp.status()}`);
      }
      return (await resp.json()) as { cartId: string; totalItems: number };
    },
    async syncBarrier(ctx) {
      // Re-sync client SPA store so checkout screen reflects the server-side cart
      await ctx.driver.page.goto('/checkout');
    },
    async compensate(ctx, output) {
      await ctx.driver.request.delete(`/api/cart/${output.cartId}`);
    },
  });

  registry.register({
    id: 'signout-api-setup',
    intent: SignOut,
    transport: 'api',
    traits: {},
    async execute(ctx) {
      await ctx.driver.request.post('/api/auth/logout');
      return { signedOut: true };
    },
  });
}
