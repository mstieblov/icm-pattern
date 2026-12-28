import { expect } from '@playwright/test';
import type { DomainOracle, DomainOutcome } from '../../../../../reference/ts/contracts.ts';
import type { PlaywrightDriverHandle } from '../../platform/driver.ts';
import type { OrderReceipt, OrderRejectionCode } from './checkout.intents.ts';

/**
 * 3-Plane Causal Oracle for confirmed orders (ADR-0003 & ADR-0007):
 * 1. Surface Plane: confirmation ID rendered in UI
 * 2. Protocol Plane: causal mutation succeeded (REST 2xx OR GraphQL 200 without errors[])
 * 3. Telemetry Plane: zero uncaught runtime errors during checkout
 */
export const OrderConfirmedOracle: DomainOracle<
  DomainOutcome<OrderReceipt, OrderRejectionCode>,
  PlaywrightDriverHandle
> = {
  name: 'OrderConfirmedOracle',
  async verify(evidence, { driver }) {
    expect(evidence.output.status, 'Expected checkout outcome status=ok').toBe('ok');
    if (evidence.output.status !== 'ok') return;

    await expect(driver.page.getByTestId('order-confirmation-id')).toHaveText(
      evidence.output.value.orderId,
    );

    const mutation = evidence.causalRequests.find(
      (req) => req.method === 'POST' && /\/api\/orders|\/graphql/.test(req.url),
    );
    expect(mutation, 'Expected causal POST /api/orders or GraphQL mutation').toBeDefined();
    expect(
      mutation?.semanticOk,
      `Causal order mutation failed: status=${mutation?.status} errorCode=${mutation?.errorCode} trace=${mutation?.traceId}`,
    ).toBe(true);

    expect(evidence.consoleFaults, 'Expected zero uncaught JS errors').toEqual([]);
  },
};

export function createOrderRejectedOracle(
  expectedCode: OrderRejectionCode,
): DomainOracle<
  { readonly status: 'rejected'; readonly code: OrderRejectionCode; readonly message?: string },
  PlaywrightDriverHandle
> {
  return {
    name: `OrderRejectedOracle(${expectedCode})`,
    async verify(evidence, { driver }) {
      expect(evidence.output.code).toBe(expectedCode);
      await expect(driver.page.getByRole('alert')).toHaveAttribute('data-error-code', expectedCode);
      expect(evidence.consoleFaults, 'Expected zero uncaught JS errors').toEqual([]);
    },
  };
}
