from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from icm_core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate


@dataclass(frozen=True)
class CartOut:
    cart_id: str


AddToCart = IntentContract[dict[str, Any], CartOut](
    name="AddToCart",
    description="Adds SKU to active cart",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)


def register_catalog_domain(registry: IcmRegistry[dict[str, Any]]) -> None:
    registry.register(
        IntentBinding(
            binding_id="cart:api-setup",
            intent=AddToCart,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda ctx, inp: CartOut(cart_id=f"{ctx.shard_namespace}-{inp['sku']}"),
            sync_barrier_fn=lambda ctx, out: ctx.driver.setdefault("events", []).append(
                f"sync:{out.cart_id}"
            ),
        )
    )
