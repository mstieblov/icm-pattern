import { okOutcome, rejectedOutcome } from '../../../../../reference/ts/contracts.ts';
import type { IcmRegistry } from '../../../../../reference/ts/resolver.ts';
import { Authenticate } from '../../intents/auth.intents.ts';
import { AddToCart, SearchProduct } from '../../intents/catalog.intents.ts';
import { SubmitOrder } from '../../intents/checkout.intents.ts';
import type { PlaywrightDriverHandle } from '../api/setup.bindings.ts';
import { CatalogSearchFacet } from '../facets/catalog.facet.ts';
import { CheckoutPaymentFacet } from '../facets/checkout.facet.ts';
import { LoginFacet } from '../facets/login.facet.ts';

/**
 * UI bindings executed during `icm.target()` (and as fallback if no API setup binding exists).
 * Composes stateless Facets instead of inheriting from a monolithic BasePage.
 */
export function registerUiBindings(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  registry.register({
    id: 'auth-ui',
    intent: Authenticate,
    transport: 'ui',
    traits: {},
    async execute(ctx, input) {
      await ctx.driver.page.goto('/login');
      const userId = await LoginFacet.bind(ctx.driver.page).signIn(input.email, input.password);
      return { userId, token: 'ui-session' };
    },
  });

  registry.register({
    id: 'search-product-ui',
    intent: SearchProduct,
    transport: 'ui',
    traits: {},
    async execute(ctx, input) {
      await ctx.driver.page.goto('/');
      const { firstSku } = await CatalogSearchFacet.bind(ctx.driver.page).search(input.query);
      return { matchCount: firstSku ? 1 : 0, firstSku };
    },
  });

  registry.register({
    id: 'add-to-cart-ui',
    intent: AddToCart,
    transport: 'ui',
    traits: {},
    async execute(ctx, input) {
      await ctx.driver.page.goto(`/products/${input.sku}`);
      const totalItems = await CatalogSearchFacet.bind(ctx.driver.page).addCurrentToCart();
      return { cartId: 'ui-active-cart', totalItems };
    },
  });

  registry.register({
    id: 'submit-order-ui',
    intent: SubmitOrder,
    transport: 'ui',
    traits: {},
    async execute(ctx, input) {
      await ctx.driver.page.goto('/checkout');
      // Optional mid-flow yield point for context interceptors (e.g., 2FA, consent, A/B steps)
      await ctx.checkpoint('payment-confirmation');
      const outcome = await CheckoutPaymentFacet.bind(ctx.driver.page).submitPayment(input.cardToken);
      if (outcome.kind === 'rejected') {
        const code = /expired/i.test(outcome.message)
          ? 'CARD_EXPIRED'
          : /stock/i.test(outcome.message)
            ? 'OUT_OF_STOCK'
            : 'INSUFFICIENT_FUNDS';
        return rejectedOutcome(code, outcome.message);
      }
      return okOutcome({
        orderId: outcome.orderId,
        totalFormatted: outcome.totalFormatted,
      });
    },
  });
}
