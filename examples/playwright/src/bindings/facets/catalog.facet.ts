import { defineFacet, slot } from '../../../../../reference/ts/playwright-facet.ts';

/**
 * Stateless UI Facet covering catalog search and quick add-to-cart controls.
 */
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
    resultSkuBadge: slot({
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
      const firstSku = (await ui.resultSkuBadge.innerText()).trim();
      return { firstSku };
    },
    async addCurrentToCart(ui) {
      await ui.addToCartButton.click();
      const countText = (await ui.cartCountBadge.innerText()).trim();
      return Number.parseInt(countText, 10) || 0;
    },
  },
});
