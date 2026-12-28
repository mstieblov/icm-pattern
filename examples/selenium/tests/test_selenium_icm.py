from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import IcmRegistry, IcmSession, RuntimeTraits
from selenium_icm import (
    Authenticate,
    BiDiCausalEnvelope,
    PopulateCart,
    SubmitOrder,
    make_selenium_bindings,
)


class FakeElement:
    def __init__(self, text: str = "") -> None:
        self.text = text
        self.clicked = False
        self.typed: list[str] = []

    def click(self) -> None:
        self.clicked = True

    def send_keys(self, text: str) -> None:
        self.typed.append(text)

    def get_attribute(self, _name: str) -> str | None:
        return None


class FakeSeleniumDriver:
    def __init__(self) -> None:
        self.current_url = ""
        self.cookies: list[dict[str, str]] = []
        self.history: list[str] = []
        self._elements = {
            '[data-testid="card-number"]': FakeElement(),
            '[data-testid="checkout-submit-btn"]': FakeElement(),
            '[data-testid="order-confirmation-id"]': FakeElement("SEL-9001"),
        }

    def get(self, url: str) -> None:
        self.current_url = url
        self.history.append(f"get:{url}")

    def add_cookie(self, cookie_dict: dict[str, str]) -> None:
        self.cookies.append(cookie_dict)

    def find_element(self, _by: str, value: str) -> FakeElement:
        return self._elements[value]


class TestSeleniumIcmAdapter(unittest.TestCase):
    def test_selenium_bidi_causal_oracle_and_cookie_sync_barrier(self) -> None:
        driver = FakeSeleniumDriver()
        registry = IcmRegistry[FakeSeleniumDriver]()
        for b in make_selenium_bindings(
            base_url="https://shop.example",
            api_login_fn=lambda email: f"tok-{email}",
            api_cart_fn=lambda sku: f"cart-{sku}",
        ):
            registry.register(b)

        session = IcmSession(registry, RuntimeTraits(platform="web", viewport="desktop"), driver)
        session.setup(Authenticate, {"email": "qa@example.com"})
        cart_id = session.setup(PopulateCart, {"sku": "SKU-7"})

        bidi = BiDiCausalEnvelope(bidi_enabled=True, causal_requests=[], console_faults=[])
        bidi.record_network("POST", "https://shop.example/api/orders", 201, {"orderId": "SEL-9001"})

        ev = session.target(
            SubmitOrder,
            {"cart_id": cart_id, "card_token": "tok_valid"},
            captured_traffic=tuple(bidi.causal_requests),
            console_faults=tuple(bidi.console_faults),
        )

        def oracle(evidence: object) -> None:
            assert ev.output.status == "ok"
            assert ev.output.value == "SEL-9001"
            assert len(ev.causal_requests) == 1 and ev.causal_requests[0].semantic_ok

        session.verify(oracle, ev)
        self.assertEqual(driver.cookies[0]["value"], "tok-qa@example.com")
        self.assertIn("get:https://shop.example/checkout", driver.history)


if __name__ == "__main__":
    unittest.main()
