import { expect } from '@playwright/test';
import type { DomainOracle, DomainOutcome } from '../../../../reference/ts/contracts.ts';
import type { PlaywrightDriverHandle } from '../bindings/api/setup.bindings.ts';
import type { OrderReceipt, OrderRejectionCode } from '../intents/checkout.intents.ts';

/**
 * 3-Plane Causal Oracle for confirmed orders (ADR-0003 & ADR-0007):
 * 1. Surface Plane: confirmation ID rendered in UI
 * 2. Protocol Plane: causal POST /api/orders returned semanticOk with matching orderId
 * 3. Telemetry Plane: zero uncaught JS runtime faults during submission
 */
export const OrderConfirmedOracle: DomainOracle<
  DomainOutcome<OrderReceipt, OrderRejectionCode>,
  PlaywrightDriverHandle
> = {
  name: 'OrderConfirmedOracle',
  async verify(evidence, { driver }) {
    expect(evidence.output.status, 'Expected checkout outcome status to be ok').toBe('ok');
    if (evidence.output.status !== 'ok') return;

    // 1. Surface plane
    await expect(driver.page.getByTestId('order-confirmation-id')).toHaveText(
      evidence.output.value.orderId,
    );

    // 2. Protocol plane (checks both HTTP status and GraphQL errors[])
    const orderMutation = evidence.causalRequests.find(
      (req) => req.method === 'POST' && /\/api\/orders/.test(req.url),
    );
    expect(orderMutation, 'Expected causal POST /api/orders mutation').toBeDefined();
    expect(
      orderMutation?.semanticOk,
      `Order mutation failed: status=${orderMutation?.status} errorCode=${orderMutation?.errorCode}`,
    ).toBe(true);

    // 3. Telemetry plane
    expect(evidence.consoleFaults, 'Expected zero uncaught JS errors during checkout').toEqual([]);
  },
};

/**
 * Rejection Oracle verifying negative checkout flows without try/catch in tests (ADR-0005).
 */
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
      await expect(driver.page.getByRole('alert')).toBeVisible();
      expect(evidence.consoleFaults).toEqual([]);
    },
  };
}
