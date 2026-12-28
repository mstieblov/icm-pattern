import { expect } from '@playwright/test';
import { Authenticate } from '../src/domains/auth/auth.intents.ts';
import { AddToCart, SearchProduct } from '../src/domains/catalog/catalog.intents.ts';
import { test } from '../src/runtime/icm.fixture.ts';

test.describe('Catalog', () => {
  test('customer can search and add a product to cart via UI', async ({ icm }) => {
    await icm.setup(Authenticate, {
      email: 'qa@example.com',
      password: process.env.QA_PASSWORD ?? 'test-password',
    });

    const found = await icm.target(SearchProduct, { query: 'running shoes' });
    expect(found.output.matchCount).toBeGreaterThan(0);

    const added = await icm.target(AddToCart, { sku: found.output.firstSku, qty: 1 });
    expect(added.output.totalItems).toBe(1);
    expect(added.consoleFaults).toEqual([]);
  });
});
