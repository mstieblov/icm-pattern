from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate
from adapter.driver import SeleniumDriverLike


@dataclass(frozen=True)
class AddToCartIn:
    sku: str


AddToCart = IntentContract[AddToCartIn, str](
    name="AddToCart",
    description="Hydrates cart state",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)


def register_catalog_domain(
    registry: IcmRegistry[SeleniumDriverLike],
    base_url: str,
    api_cart_fn: Callable[[str], str],
) -> None:
    registry.register(
        IntentBinding(
            binding_id="cart:http+route-sync",
            intent=AddToCart,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda _ctx, inp: api_cart_fn(inp.sku),
            sync_barrier_fn=lambda runtime, _cart_id: runtime.driver.get(f"{base_url}/checkout"),
        )
    )
