import type { Page } from '@playwright/test';
import { defineFacet, slot } from '../../../../../reference/ts/playwright-facet.ts';

export const CheckoutPaymentFacet = defineFacet({
  name: 'CheckoutPaymentFacet',
  slots: {
    cardTokenInput: slot({
      locate: (page) => page.getByLabel('Card number'),
      contract: { role: 'textbox', intent: 'Payment card input field', mustBeEnabled: true },
    }),
    payButton: slot({
      locate: (page) => page.getByTestId('checkout-submit-btn'),
      contract: { role: 'button', intent: 'Finalize and pay for order', mustBeEnabled: true },
    }),
    receiptOrderId: slot({
      locate: (page) => page.getByTestId('order-confirmation-id'),
      contract: { role: 'status', intent: 'Confirmed order reference ID' },
    }),
    receiptTotal: slot({
      locate: (page) => page.getByTestId('order-confirmation-total'),
      contract: { role: 'text', intent: 'Final charged order total' },
    }),
    rejectionBanner: slot({
      locate: (page) => page.getByRole('alert'),
      contract: { role: 'alert', intent: 'Structured checkout rejection banner' },
    }),
  },
  actions: {
    async submitPayment(ui, cardToken: string) {
      await ui.cardTokenInput.fill(cardToken);
      await ui.payButton.click();

      if (await ui.rejectionBanner.isVisible()) {
        const message = (await ui.rejectionBanner.innerText()).trim();
        return { kind: 'rejected' as const, message };
      }

      return {
        kind: 'ok' as const,
        orderId: (await ui.receiptOrderId.innerText()).trim(),
        totalFormatted: (await ui.receiptTotal.innerText()).trim(),
      };
    },
  },
});

/**
 * Reads structured `data-error-code` from the alert element instead of parsing localized copy.
 */
export async function readStructuredRejectionCode(page: Page): Promise<string | null> {
  return page.getByRole('alert').getAttribute('data-error-code');
}
