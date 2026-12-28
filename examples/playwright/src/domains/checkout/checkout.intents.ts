import { defineIntent, type DomainOutcome } from '../../../../../reference/ts/contracts.ts';

export interface SubmitOrderInput {
  readonly cartId: string;
  readonly cardToken: string;
}

export interface OrderReceipt {
  readonly orderId: string;
  readonly totalFormatted: string;
}

export type OrderRejectionCode = 'CARD_EXPIRED' | 'INSUFFICIENT_FUNDS' | 'OUT_OF_STOCK';

export const SubmitOrder = defineIntent<
  SubmitOrderInput,
  DomainOutcome<OrderReceipt, OrderRejectionCode>
>({
  name: 'SubmitOrder',
  description: 'Submits checkout payment and returns a confirmed receipt or typed rejection',
  preconditions: ['Authenticated', 'CartPopulated'],
  postconditions: ['OrderConfirmed'],
  invalidates: ['CartPopulated'],
  causalEndpointPattern: /\/api\/orders|\/graphql/,
  inputSchema: {
    type: 'object',
    required: ['cartId', 'cardToken'],
    properties: {
      cartId: { type: 'string' },
      cardToken: { type: 'string' },
    },
  },
});
