import { okOutcome, rejectedOutcome } from '../../../../../reference/ts/contracts.ts';
import type { IcmRegistry } from '../../../../../reference/ts/resolver.ts';
import type { PlaywrightDriverHandle } from '../../platform/driver.ts';
import { CheckoutPaymentFacet, readStructuredRejectionCode } from './checkout.facet.ts';
import { SubmitOrder, type OrderRejectionCode } from './checkout.intents.ts';

const VALID_REJECTIONS = new Set<OrderRejectionCode>([
  'CARD_EXPIRED',
  'INSUFFICIENT_FUNDS',
  'OUT_OF_STOCK',
]);

export function registerCheckoutDomain(registry: IcmRegistry<PlaywrightDriverHandle>): void {
  registry.register({
    id: 'checkout:ui-web',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { platform: 'web' },
    async execute(ctx, input) {
      await ctx.driver.page.goto('/checkout');
      // Named mid-flow checkpoint: cross-cutting interceptors (2FA, consent, experiments) attach here
      await ctx.checkpoint('payment-compliance');
      const result = await CheckoutPaymentFacet.bind(ctx.driver.page).submitPayment(input.cardToken);
      if (result.kind === 'rejected') {
        const rawCode = await readStructuredRejectionCode(ctx.driver.page);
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

  // Orthogonal mid-flow interceptor injected ONLY when `terms_v2` feature flag is active
  // (Zero duplication of checkout:ui-web)
  registry.registerInterceptor({
    id: 'checkout:terms-v2-consent',
    intent: SubmitOrder,
    transport: 'ui',
    traits: { flags: ['terms_v2'] },
    checkpoints: {
      'payment-compliance': async (ctx) => {
        await ctx.driver.page.getByTestId('terms-v2-consent-checkbox').check();
      },
    },
  });
}
