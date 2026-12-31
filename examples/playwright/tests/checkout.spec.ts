import { Authenticate } from '../src/domains/auth/auth.intents.ts';
import { AddToCart } from '../src/domains/catalog/catalog.intents.ts';
import { SubmitOrder } from '../src/domains/checkout/checkout.intents.ts';
import {
  createOrderRejectedOracle,
  OrderConfirmedOracle,
} from '../src/domains/checkout/checkout.oracle.ts';
import { test } from '../src/runtime/flow.fixture.ts';

test.describe('Checkout', () => {
  test('completes checkout with valid payment card', async ({ flow }) => {
    await flow.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });
    const cart = await flow.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

    // Runs unchanged across desktop-web, mobile-web, and desktop-web-terms-v2 (checkpoint interceptor)
    const order = await flow.target(SubmitOrder, {
      cartId: cart.cartId,
      cardToken: 'tok_visa_valid',
    });

    await flow.verify(OrderConfirmedOracle, order);
  });

  test('reports structured rejection when card is expired (no try/catch)', async ({ flow }) => {
    await flow.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });
    const cart = await flow.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

    const rejection = await flow.targetExpectRejection(SubmitOrder, {
      cartId: cart.cartId,
      cardToken: 'tok_visa_expired',
    });

    await flow.verify(createOrderRejectedOracle('CARD_EXPIRED'), rejection);
  });
});
