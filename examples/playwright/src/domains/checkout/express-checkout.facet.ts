import { defineFacet, slot } from '../../core/playwright-facet.ts';

/**
 * Stateless UI Facet for the `express_checkout_v3` experiment.
 * Lives beside the standard CheckoutPaymentFacet with zero inheritance coupling.
 */
export const ExpressCheckoutFacet = defineFacet({
  name: 'ExpressCheckoutFacet',
  slots: {
    oneClickPayButton: slot({
      locate: (page) => page.getByTestId('express-v3-one-click-pay'),
      contract: {
        role: 'button',
        intent: 'Complete express one-click checkout',
        mustBeEnabled: true,
      },
    }),
    receiptOrderId: slot({
      locate: (page) => page.getByTestId('order-confirmation-id'),
      contract: { role: 'status', intent: 'Confirmed order reference ID' },
    }),
    receiptTotal: slot({
      locate: (page) => page.getByTestId('order-confirmation-total'),
      contract: { role: 'text', intent: 'Final charged order total' },
    }),
  },
  actions: {
    async oneClickPay(ui) {
      await ui.oneClickPayButton.click();
      return {
        kind: 'ok' as const,
        orderId: (await ui.receiptOrderId.innerText()).trim(),
        totalFormatted: (await ui.receiptTotal.innerText()).trim(),
      };
    },
  },
});
