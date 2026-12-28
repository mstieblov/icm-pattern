"""
Dynamic Robot Framework library backed by the hardened Python ICM kernel.
Replaces brand/locale `.resource` file combinatorics with typed Intent dispatch.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import (
    BindingContext,
    DomainOutcome,
    IcmRegistry,
    IcmSession,
    IntentContract,
    RuntimeTraits,
    SemanticSlotContract,
    TraitPredicate,
    IntentBinding,
    ok_outcome,
    rejected_outcome,
)


@dataclass(frozen=True)
class AuthIn:
    email: str


@dataclass(frozen=True)
class AuthOut:
    user_id: str
    token: str


@dataclass(frozen=True)
class AddToCartIn:
    sku: str
    qty: int


@dataclass(frozen=True)
class CartOut:
    cart_id: str


@dataclass(frozen=True)
class SubmitOrderIn:
    cart_id: str
    card_token: str


@dataclass(frozen=True)
class OrderOut:
    order_id: str


INTENTS: dict[str, IntentContract[Any, Any]] = {
    "Authenticate": IntentContract(
        name="Authenticate",
        description="Authenticates customer session",
        postconditions=("Authenticated",),
    ),
    "AddToCart": IntentContract(
        name="AddToCart",
        description="Adds SKU to active cart",
        preconditions=("Authenticated",),
        postconditions=("CartPopulated",),
    ),
    "SubmitOrder": IntentContract(
        name="SubmitOrder",
        description="Submits checkout payment",
        preconditions=("Authenticated", "CartPopulated"),
        postconditions=("OrderConfirmed",),
        invalidates=("CartPopulated",),
    ),
}


def build_default_registry() -> IcmRegistry[dict[str, Any]]:
    registry: IcmRegistry[dict[str, Any]] = IcmRegistry()

    registry.register(
        IntentBinding(
            binding_id="auth:api-setup",
            intent=INTENTS["Authenticate"],
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda ctx, inp: AuthOut(user_id=inp["email"], token=f"tok-{ctx.shard_namespace}"),
            sync_barrier_fn=lambda ctx, out: ctx.driver.setdefault("cookies", []).append(out.token),
            compensate_fn=lambda ctx, _out: ctx.driver.setdefault("events", []).append("logout"),
        )
    )
    registry.register(
        IntentBinding(
            binding_id="cart:api-setup",
            intent=INTENTS["AddToCart"],
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda ctx, inp: CartOut(cart_id=f"{ctx.shard_namespace}-{inp['sku']}"),
            sync_barrier_fn=lambda ctx, out: ctx.driver.setdefault("events", []).append(f"sync:{out.cart_id}"),
        )
    )
    registry.register(
        IntentBinding(
            binding_id="checkout:ui",
            intent=INTENTS["SubmitOrder"],
            transport="ui",
            traits=TraitPredicate(),
            execute_fn=lambda ctx, inp: (
                rejected_outcome("CARD_EXPIRED", "Card expired")
                if inp["card_token"] == "tok_expired"
                else ok_outcome(OrderOut(order_id=f"ORD-{inp['cart_id']}"))
            ),
        )
    )
    return registry


class IcmRobotLibrary:
    """
    Expose ICM directly to `.robot` files via Robot Framework's library API:
      - `Setup Intent    Authenticate    email=qa@example.com`
      - `Target Intent   SubmitOrder     cart_id=${cart.cart_id}    card_token=tok_valid`
      - `Verify Oracle   OrderConfirmed  ${order}`
    """

    ROBOT_LIBRARY_SCOPE = "TEST"

    def __init__(
        self,
        platform: str = "web",
        viewport: str = "desktop",
        flags: str = "",
        driver: dict[str, Any] | None = None,
    ) -> None:
        parsed_flags = frozenset(f.strip() for f in flags.split(",") if f.strip())
        self._traits = RuntimeTraits(
            platform=platform,  # type: ignore[arg-type]
            viewport=viewport,  # type: ignore[arg-type]
            flags=parsed_flags,
        )
        self._driver: dict[str, Any] = driver if driver is not None else {"events": []}
        self._session = IcmSession(build_default_registry(), self._traits, self._driver)

    def setup_intent(self, intent_name: str, **kwargs: Any) -> Any:
        intent = self._get_intent(intent_name)
        return self._session.setup(intent, kwargs)

    def target_intent(self, intent_name: str, **kwargs: Any) -> Any:
        intent = self._get_intent(intent_name)
        return self._session.target(intent, kwargs)

    def target_intent_expect_rejection(self, intent_name: str, **kwargs: Any) -> Any:
        intent = self._get_intent(intent_name)
        return self._session.target_expect_rejection(intent, kwargs)

    def verify_oracle(self, oracle_name: str, evidence: Any, expected_code: str | None = None) -> None:
        if oracle_name == "OrderConfirmed":
            def _check(ev: Any) -> None:
                if not isinstance(ev.output, DomainOutcome) or ev.output.status != "ok":
                    raise AssertionError(f"OrderConfirmed failed: {ev.output}")
        elif oracle_name == "OrderRejected":
            def _check(ev: Any) -> None:
                if not isinstance(ev.output, DomainOutcome) or ev.output.code != expected_code:
                    raise AssertionError(
                        f"OrderRejected expected '{expected_code}', got: {ev.output}"
                    )
        else:
            raise KeyError(f"Unknown ICM oracle: {oracle_name}")

        self._session.verify(_check, evidence)

    def teardown_icm(self) -> list[BaseException]:
        return self._session.teardown()

    def _get_intent(self, name: str) -> IntentContract[Any, Any]:
        if name not in INTENTS:
            raise KeyError(f"Unknown ICM intent: {name}. Registered: {sorted(INTENTS)}")
        return INTENTS[name]
