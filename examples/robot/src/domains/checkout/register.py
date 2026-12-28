from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from icm_core import (
    DomainOutcome,
    IcmRegistry,
    IntentBinding,
    IntentContract,
    TraitPredicate,
    ok_outcome,
    rejected_outcome,
)


@dataclass(frozen=True)
class OrderOut:
    order_id: str


SubmitOrder = IntentContract[dict[str, Any], DomainOutcome[OrderOut, str]](
    name="SubmitOrder",
    description="Submits checkout payment",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


def order_confirmed_oracle(ev: Any) -> None:
    if not isinstance(ev.output, DomainOutcome) or ev.output.status != "ok":
        raise AssertionError(f"OrderConfirmed failed: {ev.output}")


def make_order_rejected_oracle(expected_code: str | None) -> Any:
    def _check(ev: Any) -> None:
        if not isinstance(ev.output, DomainOutcome) or ev.output.code != expected_code:
            raise AssertionError(f"OrderRejected expected '{expected_code}', got: {ev.output}")
    return _check


def register_checkout_domain(registry: IcmRegistry[dict[str, Any]]) -> None:
    registry.register(
        IntentBinding(
            binding_id="checkout:ui",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(),
            execute_fn=lambda _ctx, inp: (
                rejected_outcome("CARD_EXPIRED", "Card expired")
                if inp["card_token"] == "tok_expired"
                else ok_outcome(OrderOut(order_id=f"ORD-{inp['cart_id']}"))
            ),
        )
    )
