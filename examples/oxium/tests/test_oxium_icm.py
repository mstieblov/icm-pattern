from __future__ import annotations

import sys
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import IcmRegistry, IcmSession, RuntimeTraits
from oxium_icm import (
    Authenticate,
    OxiumDriverHandle,
    PopulateCart,
    SubmitOrder,
    collect_netmock_causal_records,
    make_oxium_bindings,
)


class FakeOxiumLocator:
    def __init__(self, app: FakeOxiumApp, resource_id: str) -> None:
        self._app = app
        self._id = resource_id

    def tap(self) -> None:
        self._app.events.append(f"tap:{self._id}")

    def type_text(self, text: str) -> None:
        self._app.events.append(f"type:{self._id}:{text}")

    def scroll_until_visible(self, max_swipes: int = 5, dx: int = 0, dy: int = -500) -> None:
        self._app.events.append(f"scroll:{self._id}:max={max_swipes}")

    def text(self) -> str:
        return "OX-ORDER-42"


class FakeOxiumApp:
    def __init__(self) -> None:
        self.events: list[str] = []

    def id(self, resource_id: str) -> FakeOxiumLocator:
        return FakeOxiumLocator(self, resource_id)

    def open_deep_link(self, uri: str) -> None:
        self.events.append(f"deep_link:{uri}")


class FakeOxiumNetMock:
    def __init__(self) -> None:
        self.stubs: list[tuple[str, str, int]] = []
        self._captured: list[dict[str, Any]] = []

    def stub(self, method: str, path: str, status: int, json_body: dict[str, Any]) -> None:
        self.stubs.append((method, path, status))

    def record(self, method: str, url: str, status: int, body: dict[str, Any]) -> None:
        self._captured.append({"method": method, "url": url, "status": status, "response_body": body})

    def drain_captured(self) -> list[dict[str, Any]]:
        out = list(self._captured)
        self._captured.clear()
        return out


class TestOxiumIcmAdapter(unittest.TestCase):
    def test_oxium_netmock_seed_scroll_policy_and_3plane_causal_oracle(self) -> None:
        app = FakeOxiumApp()
        net = FakeOxiumNetMock()
        registry = IcmRegistry[OxiumDriverHandle]()
        for b in make_oxium_bindings():
            registry.register(b)

        session = IcmSession(
            registry,
            RuntimeTraits(platform="android", viewport="mobile"),
            OxiumDriverHandle(app=app, net=net),
            shard_namespace="dev-0",
        )

        # SETUP uses seed transport via embedded NetMock + deep_link syncBarrier
        session.setup(Authenticate, {"email": "qa@oxium.dev"})
        cart_id = session.setup(PopulateCart, {"sku": "SHOE-42"})

        net.record("POST", "https://api.myapp.dev/v2/orders", 201, {"orderId": "OX-ORDER-42"})
        ev = session.target(
            SubmitOrder,
            {"cart_id": cart_id},
            captured_traffic=collect_netmock_causal_records(net),
        )

        def oracle(evidence: Any) -> None:
            self.assertEqual(evidence.output.status, "ok")
            self.assertEqual(evidence.output.value, "OX-ORDER-42")
            self.assertTrue(evidence.causal_requests[0].semantic_ok)

        session.verify(oracle, ev)

        self.assertIn("deep_link:myapp://checkout?cart=ox-dev-0-SHOE-42", app.events)
        self.assertIn("scroll:checkout_pay_btn:max=4", app.events)
        self.assertIn("tap:checkout_pay_btn", app.events)


if __name__ == "__main__":
    unittest.main()
