from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from icm_core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate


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
            execute_fn=lambda ctx, inp: AuthOut(
                user_id=inp["email"], token=f"tok-{ctx.shard_namespace}"
            ),
            sync_barrier_fn=lambda ctx, out: ctx.driver.setdefault("cookies", []).append(out.token),
            compensate_fn=lambda ctx, _out: ctx.driver.setdefault("events", []).append("logout"),
        )
    )
