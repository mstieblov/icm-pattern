from __future__ import annotations

from dataclasses import dataclass

from core import IcmRegistry, IntentBinding, IntentContract, TraitPredicate
from adapter.driver import OxiumDriverHandle


@dataclass(frozen=True)
class AuthenticateIn:
    email: str


@dataclass(frozen=True)
class AuthenticateOut:
    token: str


Authenticate = IntentContract[AuthenticateIn, AuthenticateOut](
    name="Authenticate",
    description="Establishes an authenticated mobile session",
    postconditions=("Authenticated",),
)


def register_auth_domain(registry: IcmRegistry[OxiumDriverHandle]) -> None:
    def seed_session(runtime: object, inp: AuthenticateIn) -> AuthenticateOut:
        driver: OxiumDriverHandle = runtime.driver  # type: ignore[attr-defined]
        shard: str = runtime.shard_namespace  # type: ignore[attr-defined]
        driver.net.stub("GET", "/v1/me", 200, {"user": inp.email, "shard": shard})
        return AuthenticateOut(token=f"seeded-{shard}")

    registry.register(
        IntentBinding(
            binding_id="auth:oxium-netmock-seed",
            intent=Authenticate,
            transport="seed",
            traits=TraitPredicate(),
            execute_fn=seed_session,
            sync_barrier_fn=lambda runtime, _out: runtime.driver.app.open_deep_link("myapp://home"),
            compensate_fn=lambda runtime, _out: runtime.driver.app.open_deep_link("myapp://logout"),
        )
    )
