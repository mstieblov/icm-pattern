from __future__ import annotations

from dataclasses import dataclass

from icm_core import (
    DomainOutcome,
    IntentContract,
    SemanticSlotContract,
    SpatialScrollPolicy,
)
from adapter.driver import OxiumAppDriverLike, OxiumSlot


@dataclass(frozen=True)
class SubmitOrderIn:
    cart_id: str
    simulate_error: str | None = None


@dataclass(frozen=True)
class OrderReceipt:
    order_id: str


SubmitOrder = IntentContract[SubmitOrderIn, DomainOutcome[OrderReceipt, str]](
    name="SubmitOrder",
    description="Submits checkout payment natively on Android or iOS",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


class OxiumCheckoutFacet:
    pay_cta = OxiumSlot(
        test_id="checkout_pay_btn",
        contract=SemanticSlotContract(
            role="button",
            intent="Confirm and pay mobile order",
            must_be_enabled=True,
            scroll_policy=SpatialScrollPolicy(direction="down", max_swipes=4),
        ),
    )
    receipt_code = OxiumSlot(
        test_id="order_confirmation_code",
        contract=SemanticSlotContract(role="text", intent="Confirmed order reference code"),
    )

    @classmethod
    def submit(cls, app: OxiumAppDriverLike) -> str:
        cls.pay_cta.resolve(app).tap()
        return cls.receipt_code.resolve(app).text()
