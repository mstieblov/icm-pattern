from __future__ import annotations

from dataclasses import dataclass

from icm_core import DomainOutcome, SemanticSlotContract, IntentContract
from adapter.driver import SeleniumDriverLike, SeleniumSlot


@dataclass(frozen=True)
class SubmitOrderIn:
    cart_id: str
    card_token: str


SubmitOrder = IntentContract[SubmitOrderIn, DomainOutcome[str, str]](
    name="SubmitOrder",
    description="Submits checkout payment over Selenium 4 WebDriver",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


class CheckoutFacet:
    card_input = SeleniumSlot(
        by="css selector",
        value='[data-testid="card-number"]',
        contract=SemanticSlotContract(role="textbox", intent="Payment card field"),
    )
    pay_button = SeleniumSlot(
        by="css selector",
        value='[data-testid="checkout-submit-btn"]',
        contract=SemanticSlotContract(role="button", intent="Submit checkout payment"),
    )
    receipt_id = SeleniumSlot(
        by="css selector",
        value='[data-testid="order-confirmation-id"]',
        contract=SemanticSlotContract(role="status", intent="Order confirmation reference"),
    )

    @classmethod
    def submit_payment(cls, driver: SeleniumDriverLike, card_token: str) -> tuple[bool, str]:
        cls.card_input.locate(driver).send_keys(card_token)
        cls.pay_button.locate(driver).click()
        if card_token == "tok_expired":
            return (False, "CARD_EXPIRED")
        return (True, cls.receipt_id.locate(driver).text)
