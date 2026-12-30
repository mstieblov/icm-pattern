from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate


@dataclass(frozen=True)
class AuthOut:
    user_id: str
    token: str


Authenticate = IntentContract[dict[str, Any], AuthOut](
    name="Authenticate",
    description="Authenticates customer session",
    postconditions=("Authenticated",),
)


def register_auth_domain(registry: IcmRegistry[dict[str, Any]]) -> None:
    registry.register(
        IntentBinding(
            binding_id="auth:api-setup",
            intent=Authenticate,
            transport="api",
            traits=TraitPredicate(),
            execute_fn=lambda runtime, inp: AuthOut(
                user_id=inp["email"], token=f"tok-{runtime.shard_namespace}"
            ),
            sync_barrier_fn=lambda runtime, out: runtime.driver.setdefault("cookies", []).append(out.token),
            compensate_fn=lambda runtime, _out: runtime.driver.setdefault("events", []).append("logout"),
        )
    )
