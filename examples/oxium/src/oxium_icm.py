"""
Oxium (Rust-powered native Android / iOS / RN engine) + ICM Adapter.
Maps ICM primitives directly onto Oxium's engine capabilities:
- Lazy `AppDriver` locators over binary `FlatUiNode` IPC (2-8 ms) -> Stateless Facets
- Embedded `NetMock` HTTPS/WS proxy -> Fast `SETUP` stubbing + 3-plane Causal Oracles
- `open_deep_link(...)` -> Client `syncBarrier` (prevents stale mobile memory cache)
- `SpatialScrollPolicy` -> Bounded scrolling before Tier-2 defect classification
- `FlatUiNode` compact semantic digest -> Tier-2 anti-masking drift substrate
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import (
    CausalProtocolRecord,
    DomainOutcome,
    IntentBinding,
    IntentContract,
    SemanticSlotContract,
    SpatialScrollPolicy,
    TraitPredicate,
    classify_protocol_exchange,
    ok_outcome,
    rejected_outcome,
)


class OxiumLocatorLike(Protocol):
    def tap(self) -> None: ...
    def type_text(self, text: str) -> None: ...
    def scroll_until_visible(self, max_swipes: int = 5, dx: int = 0, dy: int = -500) -> None: ...
    def text(self) -> str: ...


class OxiumAppDriverLike(Protocol):
    def id(self, resource_id: str) -> OxiumLocatorLike: ...
    def open_deep_link(self, uri: str) -> None: ...


class OxiumNetMockLike(Protocol):
    def stub(self, method: str, path: str, status: int, json_body: dict[str, Any]) -> None: ...
    def drain_captured(self) -> list[dict[str, Any]]: ...


@dataclass(frozen=True)
class OxiumDriverHandle:
    app: OxiumAppDriverLike
    net: OxiumNetMockLike


@dataclass(frozen=True)
class OxiumSlot:
    test_id: str
    contract: SemanticSlotContract

    def resolve(self, app: OxiumAppDriverLike) -> OxiumLocatorLike:
        locator = app.id(self.test_id)
        if self.contract.scroll_policy is not None:
            locator.scroll_until_visible(max_swipes=self.contract.scroll_policy.max_swipes)
        return locator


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


Authenticate = IntentContract[dict[str, str], str](
    name="Authenticate",
    description="Seeds authenticated mobile session via NetMock or API + deep link",
    postconditions=("Authenticated",),
)

PopulateCart = IntentContract[dict[str, str], str](
    name="PopulateCart",
    description="Hydrates cart state without driving onboarding or catalog UI",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)

SubmitOrder = IntentContract[dict[str, str], DomainOutcome[str, str]](
    name="SubmitOrder",
    description="Submits checkout payment natively on Android or iOS",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


def make_oxium_bindings() -> tuple[IntentBinding[Any, Any, OxiumDriverHandle], ...]:
    auth_netmock = IntentBinding(
        binding_id="auth:oxium-netmock-setup",
        intent=Authenticate,
        transport="seed",
        traits=TraitPredicate(),
        execute_fn=lambda ctx, inp: (
            ctx.driver.net.stub(
                "GET",
                "/v1/me",
                200,
                {"user": inp["email"], "shard": ctx.shard_namespace},
            ),
            f"seeded-{ctx.shard_namespace}",
        )[1],
        sync_barrier_fn=lambda ctx, _tok: ctx.driver.app.open_deep_link("myapp://home"),
    )

    cart_netmock = IntentBinding(
        binding_id="cart:oxium-netmock-setup",
        intent=PopulateCart,
        transport="seed",
        traits=TraitPredicate(),
        execute_fn=lambda ctx, inp: (
            ctx.driver.net.stub(
                "GET",
                "/v1/cart",
                200,
                {"cartId": f"ox-{ctx.shard_namespace}-{inp['sku']}", "qty": 1},
            ),
            f"ox-{ctx.shard_namespace}-{inp['sku']}",
        )[1],
        sync_barrier_fn=lambda ctx, cart_id: ctx.driver.app.open_deep_link(
            f"myapp://checkout?cart={cart_id}"
        ),
    )

    def run_native_checkout(ctx: Any, inp: dict[str, str]) -> DomainOutcome[str, str]:
        if inp.get("simulate_error") == "CARD_EXPIRED":
            ctx.driver.net.stub(
                "POST", "/v2/orders", 422, {"code": "CARD_EXPIRED", "message": "Expired card"}
            )
            ctx.driver.app.id("checkout_pay_btn").tap()
            return rejected_outcome("CARD_EXPIRED", "Expired card")
        order_id = OxiumCheckoutFacet.submit(ctx.driver.app)
        return ok_outcome(order_id)

    checkout_android = IntentBinding(
        binding_id="checkout:oxium-android",
        intent=SubmitOrder,
        transport="ui",
        traits=TraitPredicate(platform="android"),
        execute_fn=run_native_checkout,
    )

    checkout_ios = IntentBinding(
        binding_id="checkout:oxium-ios",
        intent=SubmitOrder,
        transport="ui",
        traits=TraitPredicate(platform="ios"),
        execute_fn=run_native_checkout,
    )

    return (auth_netmock, cart_netmock, checkout_android, checkout_ios)


def collect_netmock_causal_records(net: OxiumNetMockLike) -> tuple[CausalProtocolRecord, ...]:
    records: list[CausalProtocolRecord] = []
    for raw in net.drain_captured():
        classified = classify_protocol_exchange(
            method=raw["method"],
            url=raw["url"],
            status=raw["status"],
            request_body=raw.get("request_body"),
            response_body=raw.get("response_body"),
            trace_id=raw.get("trace_id"),
        )
        if classified is not None:
            records.append(classified)
    return tuple(records)
