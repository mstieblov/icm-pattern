from __future__ import annotations

from typing import Protocol

from icm_core import (
    BindingContext,
    IcmRegistry,
    IntentBinding,
    SemanticSlotContract,
    SpatialScrollPolicy,
    TraitPredicate,
)
from contracts import AddToCart, AddToCartIn, AddToCartOut, AuthIn, AuthOut, Authenticate


class AppDriverLike(Protocol):
    """Minimal structural protocol matching Oxium / Appium / Playwright-Python adapters."""
    def open_deep_link(self, url: str) -> None: ...
    def tap_slot(self, selector: str, contract: SemanticSlotContract) -> None: ...


PAY_CTA_SLOT = SemanticSlotContract(
    role="button",
    intent="Finalize and pay for order",
    must_be_enabled=True,
    # Bounded spatial scroll policy required for virtualized mobile lists (ADR-0004)
    scroll_policy=SpatialScrollPolicy(direction="down", max_swipes=4),
)


def register_auth_and_cart_domains(registry: IcmRegistry[AppDriverLike]) -> None:
    def api_login(ctx: BindingContext[AppDriverLike], inp: AuthIn) -> AuthOut:
        return AuthOut(user_id=inp.email, token=f"tok-{ctx.shard_namespace}")

    registry.register(
        IntentBinding(
            binding_id="auth:api-setup",
            intent=Authenticate,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=api_login,
            sync_barrier_fn=lambda ctx, out: ctx.driver.open_deep_link(
                f"myapp://auth?token={out.token}"
            ),
            compensate_fn=lambda ctx, _out: ctx.driver.open_deep_link("myapp://logout"),
        )
    )

    def api_add_cart(ctx: BindingContext[AppDriverLike], inp: AddToCartIn) -> AddToCartOut:
        return AddToCartOut(cart_id=f"{ctx.shard_namespace}-{inp.sku}", total_items=inp.qty)

    registry.register(
        IntentBinding(
            binding_id="cart:api-setup",
            intent=AddToCart,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=api_add_cart,
            sync_barrier_fn=lambda ctx, out: ctx.driver.open_deep_link(
                f"myapp://checkout?cart={out.cart_id}"
            ),
        )
    )
