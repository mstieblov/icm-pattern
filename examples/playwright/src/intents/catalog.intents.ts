import { defineIntent } from '../../../../reference/ts/contracts.ts';

export interface SearchProductInput {
  readonly query: string;
}

export interface SearchProductOutput {
  readonly matchCount: number;
  readonly firstSku: string;
}

export const SearchProduct = defineIntent<SearchProductInput, SearchProductOutput>({
  name: 'SearchProduct',
  description: 'Searches the catalog and returns matching product summary',
  causalEndpointPattern: /\/api\/catalog\/search|\/graphql/,
  inputSchema: {
    type: 'object',
    required: ['query'],
    properties: {
      query: { type: 'string' },
    },
  },
});

export interface AddToCartInput {
  readonly sku: string;
  readonly qty: number;
}

export interface AddToCartOutput {
  readonly cartId: string;
  readonly totalItems: number;
}

export const AddToCart = defineIntent<AddToCartInput, AddToCartOutput>({
  name: 'AddToCart',
  description: 'Adds a product SKU and quantity to the active cart',
  preconditions: ['Authenticated'],
  postconditions: ['CartPopulated'],
  causalEndpointPattern: /\/api\/cart\/items/,
  inputSchema: {
    type: 'object',
    required: ['sku', 'qty'],
    properties: {
      sku: { type: 'string' },
      qty: { type: 'number', minimum: 1 },
    },
  },
});
