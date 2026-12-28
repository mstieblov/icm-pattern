import { IcmRegistry } from '../../../../reference/ts/resolver.ts';
import {
  registerApiSetupBindings,
  type PlaywrightDriverHandle,
} from '../bindings/api/setup.bindings.ts';
import { registerUiBindings } from '../bindings/ui.bindings.ts';
import { Authenticate, SignOut } from '../intents/auth.intents.ts';
import { AddToCart, SearchProduct } from '../intents/catalog.intents.ts';
import { SubmitOrder } from '../intents/checkout.intents.ts';

export const allIntents = [Authenticate, SignOut, SearchProduct, AddToCart, SubmitOrder] as const;

export function createIcmRegistry(): IcmRegistry<PlaywrightDriverHandle> {
  const registry = new IcmRegistry<PlaywrightDriverHandle>();
  registerApiSetupBindings(registry);
  registerUiBindings(registry);
  return registry;
}
