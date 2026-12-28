import { expect } from '@playwright/test';
import { AddToCart, SearchProduct } from '../src/intents/catalog.intents.ts';
import { Authenticate } from '../src/intents/auth.intents.ts';
import { test } from '../src/runtime/icm.fixture.ts';

test.describe('Catalog search and cart', () => {
  test('customer can search for a product and add it to cart via UI', async ({ icm }) => {
    // SETUP runs fast API login + cookie syncBarrier
    await icm.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });

    // TARGET verifies search + add-to-cart through the actual UI
    const found = await icm.target(SearchProduct, { query: 'running shoes' });
    expect(found.output.matchCount).toBeGreaterThan(0);

    const added = await icm.target(AddToCart, { sku: found.output.firstSku, qty: 1 });
    expect(added.output.totalItems).toBe(1);
    expect(added.consoleFaults).toEqual([]);
  });
});
