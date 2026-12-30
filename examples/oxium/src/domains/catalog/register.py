from __future__ import annotations

from dataclasses import dataclass

from core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate
from adapter.driver import OxiumDriverHandle


@dataclass(frozen=True)
class AddToCartIn:
    sku: str
    qty: int = 1


@dataclass(frozen=True)
class CartOut:
    cart_id: str


AddToCart = IntentContract[AddToCartIn, CartOut](
    name="AddToCart",
    description="Hydrates active cart state",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)


def register_catalog_domain(registry: IcmRegistry[OxiumDriverHandle]) -> None:
    def seed_cart(runtime: object, inp: AddToCartIn) -> CartOut:
        driver: OxiumDriverHandle = runtime.driver  # type: ignore[attr-defined]
        shard: str = runtime.shard_namespace  # type: ignore[attr-defined]
        cart_id = f"ox-{shard}-{inp.sku}"
        driver.net.stub("GET", "/v1/cart", 200, {"cartId": cart_id, "qty": inp.qty})
        return CartOut(cart_id=cart_id)

    registry.register(
        IntentBinding(
            binding_id="cart:oxium-netmock-seed",
            intent=AddToCart,
            transport="seed",
            traits=TraitPredicate(),
            execute_fn=seed_cart,
            sync_barrier_fn=lambda runtime, out: runtime.driver.app.open_deep_link(
                f"myapp://checkout?cart={out.cart_id}"
            ),
        )
    )
