import { defineFacet, slot } from '../../../../../reference/ts/playwright-facet.ts';

export const CatalogSearchFacet = defineFacet({
  name: 'CatalogSearchFacet',
  slots: {
    searchInput: slot({
      locate: (page) => page.getByRole('searchbox', { name: 'Search products' }),
      contract: { role: 'searchbox', intent: 'Global catalog search input', mustBeEnabled: true },
    }),
    searchSubmit: slot({
      locate: (page) => page.getByRole('button', { name: 'Search' }),
      contract: { role: 'button', intent: 'Trigger catalog search query', mustBeEnabled: true },
    }),
    firstSkuBadge: slot({
      locate: (page) => page.getByTestId('first-product-sku'),
      contract: { role: 'text', intent: 'First matching product SKU badge' },
    }),
    addToCartButton: slot({
      locate: (page) => page.getByTestId('add-to-cart-primary'),
      contract: { role: 'button', intent: 'Add displayed product to cart', mustBeEnabled: true },
    }),
    cartCountBadge: slot({
      locate: (page) => page.getByTestId('header-cart-count'),
      contract: { role: 'status', intent: 'Active cart item count indicator' },
    }),
  },
  actions: {
    async search(ui, query: string) {
      await ui.searchInput.fill(query);
      await ui.searchSubmit.click();
      return { firstSku: (await ui.firstSkuBadge.innerText()).trim() };
    },
    async addCurrentToCart(ui) {
      await ui.addToCartButton.click();
      const raw = (await ui.cartCountBadge.innerText()).trim();
      return Number.parseInt(raw, 10) || 0;
    },
  },
});
