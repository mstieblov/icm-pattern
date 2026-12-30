import type { IcmRegistry } from '../../core/resolver.ts';
import type { PlaywrightDriverHandle } from '../../platform/driver.ts';
import { CatalogSearchFacet } from './catalog.facet.ts';
import { AddToCart, SearchProduct } from './catalog.intents.ts';

export function registerCatalogDomain(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  registry.register({
    id: 'cart:api-setup',
    intent: AddToCart,
    transport: 'api',
    traits: {},
    async execute({ driver: { request }, shardNamespace }, input) {
      const resp = await request.post('/api/cart/items', {
        data: { ...input, idempotencyKey: `${shardNamespace}:${input.sku}` },
      });
      if (!resp.ok()) {
        throw new Error(`API AddToCart failed: HTTP ${resp.status()}`);
      }
      return (await resp.json()) as { cartId: string; totalItems: number };
    },
    async syncBarrier({ driver: { page } }) {
      // Force client SPA store hydration so the next UI TARGET step never reads stale cart state
      await page.goto('/checkout');
    },
    async compensate({ driver: { request } }, output) {
      await request.delete(`/api/cart/${output.cartId}`);
    },
  });

  registry.register({
    id: 'search:ui-web',
    intent: SearchProduct,
    transport: 'ui',
    traits: { platform: 'web' },
    async execute({ driver: { page } }, input) {
      await page.goto('/');
      const { firstSku } = await CatalogSearchFacet.bind(page).search(input.query);
      return { matchCount: firstSku ? 1 : 0, firstSku };
    },
  });

  registry.register({
    id: 'cart:ui-web',
    intent: AddToCart,
    transport: 'ui',
    traits: { platform: 'web' },
    async execute({ driver: { page }, shardNamespace }, input) {
      await page.goto(`/products/${input.sku}`);
      const totalItems = await CatalogSearchFacet.bind(page).addCurrentToCart();
      return { cartId: `${shardNamespace}:ui-cart`, totalItems };
    },
  });
}
