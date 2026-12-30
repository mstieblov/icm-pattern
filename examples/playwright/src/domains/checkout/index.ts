import { okOutcome, rejectedOutcome } from '../../core/contracts.ts';
import type { IcmRegistry } from '../../core/resolver.ts';
import type { PlaywrightDriverHandle } from '../../platform/driver.ts';
import { CheckoutPaymentFacet, readStructuredRejectionCode } from './checkout.facet.ts';
import { SubmitOrder, type OrderRejectionCode } from './checkout.intents.ts';
import { ExpressCheckoutFacet } from './express-checkout.facet.ts';

const VALID_REJECTIONS = new Set<OrderRejectionCode>([
  'CARD_EXPIRED',
  'INSUFFICIENT_FUNDS',
  'OUT_OF_STOCK',
]);

export function registerCheckoutDomain(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  // Default web checkout flow
  registry.register({
    id: 'checkout:ui-web',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { platform: 'web' },
    async execute({ driver: { page }, checkpoint }, input) {
      await page.goto('/checkout');
      await checkpoint('shipping-options');
      await checkpoint('payment-compliance');
      const result = await CheckoutPaymentFacet.bind(page).submitPayment(input.cardToken);
      if (result.kind === 'rejected') {
        const rawCode = await readStructuredRejectionCode(page);
        if (!rawCode || !VALID_REJECTIONS.has(rawCode as OrderRejectionCode)) {
          throw new Error(
            `Checkout alert missing valid data-error-code attribute (got: ${String(rawCode)})`,
          );
        }
        return rejectedOutcome(rawCode as OrderRejectionCode, result.message);
      }
      return okOutcome({
        orderId: result.orderId,
        totalFormatted: result.totalFormatted,
      });
    },
  });

  // Feature-flag strategy override: wins automatically when `express_checkout_v3` is active
  // (flag weight 32 > platform weight 8) — zero changes to tests or default checkout!
  registry.register({
    id: 'checkout:ui-express-v3',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { platform: 'web', flags: ['express_checkout_v3'] },
    async execute({ driver: { page }, checkpoint }) {
      await page.goto('/checkout/express');
      await checkpoint('shipping-options');
      await checkpoint('payment-compliance');
      const result = await ExpressCheckoutFacet.bind(page).oneClickPay();
      return okOutcome({
        orderId: result.orderId,
        totalFormatted: result.totalFormatted,
      });
    },
  });

  // Condition 1 (Feature Flag): adds mandatory consent checkbox without duplicating checkout flows
  registry.registerInterceptor({
    id: 'checkout:terms-v2-consent',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { flags: ['terms_v2'] },
    checkpoints: {
      'payment-compliance': async ({ driver: { page } }) => {
        await page.getByTestId('terms-v2-consent-checkbox').check();
      },
    },
  });

  // Condition 2 (User Tier): auto-selects free priority shipping for VIP accounts
  registry.registerInterceptor({
    id: 'checkout:vip-priority-shipping',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { tier: 'vip' },
    checkpoints: {
      'shipping-options': async ({ driver: { page } }) => {
        await page.getByTestId('shipping-vip-priority-radio').check();
      },
    },
  });
}
