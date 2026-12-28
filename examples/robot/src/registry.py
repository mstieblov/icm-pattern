from __future__ import annotations

from typing import Any

from icm_core import IcmRegistry, IntentContract
from domains.auth.register import Authenticate, register_auth_domain
from domains.catalog.register import AddToCart, register_catalog_domain
from domains.checkout.register import (
    SubmitOrder,
    make_order_rejected_oracle,
    order_confirmed_oracle,
    register_checkout_domain,
)

INTENTS: dict[str, IntentContract[Any, Any]] = {
    "Authenticate": Authenticate,
    "AddToCart": AddToCart,
    "SubmitOrder": SubmitOrder,
}


def resolve_oracle(name: str, expected_code: str | None = None) -> Any:
    if name == "OrderConfirmed":
        return order_confirmed_oracle
    if name == "OrderRejected":
        return make_order_rejected_oracle(expected_code)
    raise KeyError(f"Unknown ICM oracle: {name}")


def create_registry() -> IcmRegistry[dict[str, Any]]:
    registry: IcmRegistry[dict[str, Any]] = IcmRegistry()
    register_auth_domain(registry)
    register_catalog_domain(registry)
    register_checkout_domain(registry)
    return registry
