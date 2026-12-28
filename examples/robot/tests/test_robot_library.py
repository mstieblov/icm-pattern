from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "libraries"))

from IcmRobotLibrary import IcmRobotLibrary


class TestIcmRobotLibrary(unittest.TestCase):
    def test_robot_keyword_flow_happy_path_and_teardown(self) -> None:
        lib = IcmRobotLibrary(platform="web", viewport="desktop")
        lib.setup_intent("Authenticate", email="qa@example.com")
        cart = lib.setup_intent("AddToCart", sku="SHOE-42", qty=1)
        order = lib.target_intent("SubmitOrder", cart_id=cart.cart_id, card_token="tok_valid")
        lib.verify_oracle("OrderConfirmed", order)
        self.assertEqual(lib.teardown_icm(), [])

    def test_robot_keyword_flow_typed_rejection(self) -> None:
        lib = IcmRobotLibrary(platform="web", viewport="desktop")
        lib.setup_intent("Authenticate", email="qa@example.com")
        cart = lib.setup_intent("AddToCart", sku="SHOE-42", qty=1)
        rej = lib.target_intent_expect_rejection(
            "SubmitOrder", cart_id=cart.cart_id, card_token="tok_expired"
        )
        lib.verify_oracle("OrderRejected", rej, expected_code="CARD_EXPIRED")


if __name__ == "__main__":
    unittest.main()
