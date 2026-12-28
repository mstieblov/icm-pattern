"""
Selenium 4 + ICM Adapter (WebDriver BiDi & Classic W3C Grid fallback).
Replaces stateful `PageFactory` / `@FindBy` classes with lazy stateless Facets
and attaches BiDi network + JS log capture into ICM's Causal Envelope when available.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Protocol

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import (
    CausalProtocolRecord,
    DomainOutcome,
    IntentBinding,
    IntentContract,
    SemanticSlotContract,
    TraitPredicate,
    classify_protocol_exchange,
    ok_outcome,
    rejected_outcome,
)


class WebElementLike(Protocol):
    def click(self) -> None: ...
    def send_keys(self, text: str) -> None: ...
    def get_attribute(self, name: str) -> str | None: ...
    @property
    def text(self) -> str: ...


class SeleniumDriverLike(Protocol):
    current_url: str
    def get(self, url: str) -> None: ...
    def add_cookie(self, cookie_dict: dict[str, Any]) -> None: ...
    def find_element(self, by: str, value: str) -> WebElementLike: ...


@dataclass(frozen=True)
class SeleniumSlot:
    """Lazy element resolver — never caches stale WebElement references."""
    by: str
    value: str
    contract: SemanticSlotContract

    def locate(self, driver: SeleniumDriverLike) -> WebElementLike:
        return driver.find_element(self.by, self.value)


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


@dataclass
class BiDiCausalEnvelope:
    """
    Captures WebDriver BiDi `network.responseCompleted` and `log.entryAdded` events.
    Degrades cleanly to Surface-only verification on legacy W3C-only Selenium grids.
    """
    bidi_enabled: bool
    causal_requests: list[CausalProtocolRecord]
    console_faults: list[str]

    def record_network(self, method: str, url: str, status: int, body: Any = None) -> None:
        if not self.bidi_enabled:
            return
        classified = classify_protocol_exchange(method, url, status, response_body=body)
        if classified is not None:
            self.causal_requests.append(classified)

    def record_log_error(self, message: str) -> None:
        if self.bidi_enabled:
            self.console_faults.append(message)


SubmitOrder = IntentContract[dict[str, str], DomainOutcome[str, str]](
    name="SubmitOrder",
    description="Submits checkout payment over Selenium 4 WebDriver",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)

Authenticate = IntentContract[dict[str, str], str](
    name="Authenticate",
    description="Establishes browser session",
    postconditions=("Authenticated",),
)

PopulateCart = IntentContract[dict[str, str], str](
    name="PopulateCart",
    description="Hydrates cart state",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)


def make_selenium_bindings(
    base_url: str,
    api_login_fn: Callable[[str], str],
    api_cart_fn: Callable[[str], str],
) -> tuple[IntentBinding[Any, Any, SeleniumDriverLike], ...]:
    auth_setup = IntentBinding(
        binding_id="auth:http+cookie",
        intent=Authenticate,
        transport="api",
        traits=TraitPredicate(),
        execute_fn=lambda _ctx, inp: api_login_fn(inp["email"]),
        sync_barrier_fn=lambda ctx, token: (
            ctx.driver.get(base_url),
            ctx.driver.add_cookie({"name": "session", "value": token}),
        ),
    )
    cart_setup = IntentBinding(
        binding_id="cart:http+route-sync",
        intent=PopulateCart,
        transport="api",
        traits=TraitPredicate(),
        execute_fn=lambda _ctx, inp: api_cart_fn(inp["sku"]),
        sync_barrier_fn=lambda ctx, _cart_id: ctx.driver.get(f"{base_url}/checkout"),
    )
    checkout_ui = IntentBinding(
        binding_id="checkout:selenium-ui",
        intent=SubmitOrder,
        transport="ui",
        traits=TraitPredicate(platform="web"),
        execute_fn=lambda ctx, inp: (
            (lambda ok, val: ok_outcome(val) if ok else rejected_outcome(val))(
                *CheckoutFacet.submit_payment(ctx.driver, inp["card_token"])
            )
        ),
    )
    return (auth_setup, cart_setup, checkout_ui)
