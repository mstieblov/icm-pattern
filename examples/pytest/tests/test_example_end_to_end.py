"""
Runnable end-to-end verification of the pytest ICM example (zero external pip installs required).
Demonstrates omnichannel Mobile (Oxium-style) + Web (Playwright-style) choreography,
capability pruning, checkpoint interceptors, syncBarrier hydration, and LIFO teardown.
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import IcmSession, RuntimeTraits, SemanticSlotContract, classify_protocol_exchange, diagnose_matrix
from contracts import (
    AddToCart,
    AddToCartIn,
    ApproveFlaggedOrder,
    ApproveFlaggedOrderIn,
    AuthIn,
    Authenticate,
    SubmitOrder,
    SubmitOrderIn,
)
from registry import create_registry


class RecordingDriver:
    def __init__(self, label: str) -> None:
        self.label = label
        self.events: list[str] = []

    def open_deep_link(self, url: str) -> None:
        self.events.append(f"{self.label}:deep_link:{url}")

    def tap_slot(self, selector: str, _contract: SemanticSlotContract) -> None:
        self.events.append(f"{self.label}:tap:{selector}")


class TestOmnichannelExample(unittest.TestCase):
    def test_matrix_doctor_passes_across_android_ios_and_web(self) -> None:
        registry = create_registry()
        report = diagnose_matrix(
            registry,
            (
                RuntimeTraits(platform="android", viewport="mobile"),
                RuntimeTraits(platform="ios", viewport="mobile"),
                RuntimeTraits(platform="web", viewport="desktop"),
            ),
            (SubmitOrder,),
        )
        self.assertTrue(report["healthy"], msg=f"Unexpected doctor issues: {report}")

    def test_buyer_mobile_and_admin_web_share_typed_order_in_one_scenario(self) -> None:
        registry = create_registry()
        buyer_driver = RecordingDriver("oxium-android")
        admin_driver = RecordingDriver("playwright-web")

        buyer_icm = IcmSession(
            registry,
            RuntimeTraits(platform="android", viewport="mobile", flags=frozenset({"terms_v2"})),
            buyer_driver,
            shard_namespace="gw2",
        )
        admin_icm = IcmSession(
            registry,
            RuntimeTraits(platform="web", viewport="desktop"),
            admin_driver,
            shard_namespace="gw2",
        )

        # Mobile buyer SETUP via fast API + deep-link syncBarrier
        buyer_icm.setup(Authenticate, AuthIn(email="buyer@example.com", password="secret"))
        cart = buyer_icm.setup(AddToCart, AddToCartIn(sku="SHOE-42", qty=1))

        # Mobile buyer TARGET executes Android binding + terms_v2 checkpoint interceptor
        gql_record = classify_protocol_exchange(
            "POST",
            "https://api.example/graphql",
            200,
            request_body={"operationName": "PlaceOrder"},
            response_body={"data": {"orderId": "AND-gw2-SHOE-42"}},
        )
        assert gql_record is not None
        order_ev = buyer_icm.target(
            SubmitOrder,
            SubmitOrderIn(cart_id=cart.cart_id, card_token="tok_valid"),
            captured_traffic=(gql_record,),
        )
        buyer_icm.verify(lambda ev: self.assertEqual(ev.output.status, "ok"), order_ev)
        self.assertEqual(order_ev.checkpoints_visited, ("payment-compliance",))

        assert order_ev.output.value is not None
        # Web admin approves the exact mobile order ID
        approval_ev = admin_icm.target(
            ApproveFlaggedOrder,
            ApproveFlaggedOrderIn(order_id=order_ev.output.value.order_id),
        )
        admin_icm.verify(lambda ev: self.assertTrue(ev.output.approved), approval_ev)

        # Verify syncBarriers, checkpoint interceptor, and LIFO teardown fired cleanly
        self.assertIn("oxium-android:deep_link:myapp://checkout?cart=gw2-SHOE-42", buyer_driver.events)
        self.assertIn("oxium-android:tap:terms_v2_consent", buyer_driver.events)
        self.assertIn("oxium-android:tap:checkout_pay_btn", buyer_driver.events)
        self.assertEqual(buyer_icm.teardown(), [])
        self.assertIn("oxium-android:deep_link:myapp://logout", buyer_driver.events)

    def test_capability_discovery_prunes_web_only_backoffice_on_mobile(self) -> None:
        registry = create_registry()
        self.assertFalse(
            registry.supports(
                ApproveFlaggedOrder,
                RuntimeTraits(platform="ios", viewport="mobile"),
                ("ui",),
            )
        )
        self.assertTrue(
            registry.supports(
                ApproveFlaggedOrder,
                RuntimeTraits(platform="web", viewport="desktop"),
                ("ui",),
            )
        )


if __name__ == "__main__":
    unittest.main()
