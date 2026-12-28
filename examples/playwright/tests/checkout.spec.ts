import { Authenticate } from '../src/intents/auth.intents.ts';
import { AddToCart } from '../src/intents/catalog.intents.ts';
import { SubmitOrder } from '../src/intents/checkout.intents.ts';
import {
  createOrderRejectedOracle,
  OrderConfirmedOracle,
} from '../src/oracles/checkout.oracle.ts';
import { test } from '../src/runtime/icm.fixture.ts';

test.describe('Checkout', () => {
  test('customer can complete checkout with a valid card', async ({ icm }) => {
    // SETUP: Fast API shortcuts + syncBarrier + automatic LIFO cleanup on teardown
    await icm.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });
    const cart = await icm.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

    // TARGET: Strictly executes via UI and records causal REST/GraphQL traffic + console errors
    const order = await icm.target(SubmitOrder, {
      cartId: cart.cartId,
      cardToken: 'tok_visa_valid',
    });

    await icm.verify(OrderConfirmedOracle, order);
  });

  test('shows a typed rejection when card is expired (no try/catch)', async ({ icm }) => {
    await icm.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });
    const cart = await icm.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

    const rejection = await icm.targetExpectRejection(SubmitOrder, {
      cartId: cart.cartId,
      cardToken: 'tok_visa_expired',
    });

    await icm.verify(createOrderRejectedOracle('CARD_EXPIRED'), rejection);
  });
});
