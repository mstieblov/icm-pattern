import { IcmRegistry } from '../../../../reference/ts/resolver.ts';
import { registerAuthDomain } from '../domains/auth/index.ts';
import { Authenticate, SignOut } from '../domains/auth/auth.intents.ts';
import { registerCatalogDomain } from '../domains/catalog/index.ts';
import { AddToCart, SearchProduct } from '../domains/catalog/catalog.intents.ts';
import { registerCheckoutDomain } from '../domains/checkout/index.ts';
import { SubmitOrder } from '../domains/checkout/checkout.intents.ts';
import type { PlaywrightDriverHandle } from '../platform/driver.ts';

/**
 * Single composition root wiring self-contained domain slices.
 * Adding a new domain requires exactly one import + one `register*Domain(registry)` line.
 */
export const requiredUiIntents = [Authenticate, SearchProduct, AddToCart, SubmitOrder] as const;
export const allIntents = [Authenticate, SignOut, SearchProduct, AddToCart, SubmitOrder] as const;

export function createIcmRegistry(): IcmRegistry<PlaywrightDriverHandle> {
  const registry = new IcmRegistry<PlaywrightDriverHandle>();
  registerAuthDomain(registry);
  registerCatalogDomain(registry);
  registerCheckoutDomain(registry);
  return registry;
}
