from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate
from adapter.driver import SeleniumDriverLike


@dataclass(frozen=True)
class AuthenticateIn:
    email: str


Authenticate = IntentContract[AuthenticateIn, str](
    name="Authenticate",
    description="Establishes browser session",
    postconditions=("Authenticated",),
)


def register_auth_domain(
    registry: IcmRegistry[SeleniumDriverLike],
    base_url: str,
    api_login_fn: Callable[[str], str],
) -> None:
    registry.register(
        IntentBinding(
            binding_id="auth:http+cookie",
            intent=Authenticate,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda _ctx, inp: api_login_fn(inp.email),
            sync_barrier_fn=lambda runtime, token: (
                runtime.driver.get(base_url),
                runtime.driver.add_cookie({"name": "session", "value": token}),
            ),
        )
    )
