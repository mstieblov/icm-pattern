from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from icm_core import IntentContract, DomainOutcome


@dataclass(frozen=True)
class AuthIn:
    email: str
    password: str


@dataclass(frozen=True)
class AuthOut:
    user_id: str
    token: str


Authenticate = IntentContract[AuthIn, AuthOut](
    name="Authenticate",
    description="Authenticates customer or operator session",
    postconditions=("Authenticated",),
)


@dataclass(frozen=True)
class AddToCartIn:
    sku: str
    qty: int


@dataclass(frozen=True)
class AddToCartOut:
    cart_id: str
    total_items: int


AddToCart = IntentContract[AddToCartIn, AddToCartOut](
    name="AddToCart",
    description="Adds SKU quantity to active cart",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)


@dataclass(frozen=True)
class SubmitOrderIn:
    cart_id: str
    card_token: str


@dataclass(frozen=True)
class OrderReceipt:
    order_id: str
    total: str


SubmitOrder = IntentContract[SubmitOrderIn, DomainOutcome[OrderReceipt, str]](
    name="SubmitOrder",
    description="Submits checkout payment with typed ok/rejected outcome",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


@dataclass(frozen=True)
class ApproveFlaggedOrderIn:
    order_id: str


@dataclass(frozen=True)
class ApproveFlaggedOrderOut:
    order_id: str
    approved: bool


ApproveFlaggedOrder = IntentContract[ApproveFlaggedOrderIn, ApproveFlaggedOrderOut](
    name="ApproveFlaggedOrder",
    description="Approves a flagged customer order in the Web Backoffice",
)
