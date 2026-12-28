"""
Intent Contract Model (ICM) — Zero-Dependency Python Reference Kernel.
Supports pytest, Oxium (oxium-py), Playwright-Python, Appium, Selenium, and Robot Framework.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Generic, Literal, TypeVar

TIn = TypeVar("TIn")
TOut = TypeVar("TOut")
TDriver = TypeVar("TDriver")

TransportKind = Literal["seed", "api", "ui"]
PlatformKind = Literal["web", "android", "ios"]
ViewportKind = Literal["desktop", "mobile", "tablet"]
ExecutionPosture = Literal["SETUP", "TARGET"]

AXIS_WEIGHTS: dict[str, int] = {
    "flag": 32,
    "brand": 16,
    "platform": 8,
    "locale": 4,
    "tier": 2,
    "viewport": 1,
}

SETUP_PRIORITY: dict[TransportKind, int] = {"seed": 3, "api": 2, "ui": 1}
TARGET_PRIORITY: dict[TransportKind, int] = {"ui": 3, "api": 2, "seed": 1}


@dataclass(frozen=True)
class RuntimeTraits:
    brand: str
    locale: str
    platform: PlatformKind = "web"
    viewport: ViewportKind = "desktop"
    tier: str | None = None
    flags: frozenset[str] = field(default_factory=frozenset)


@dataclass(frozen=True)
class TraitPredicate:
    brand: str | None = None
    platform: PlatformKind | None = None
    locale: str | None = None
    viewport: ViewportKind | None = None
    tier: str | None = None
    flags: frozenset[str] = field(default_factory=frozenset)


@dataclass(frozen=True)
class IntentContract(Generic[TIn, TOut]):
    name: str
    description: str
    preconditions: tuple[str, ...] = ()
    postconditions: tuple[str, ...] = ()


@dataclass(frozen=True)
class SpatialScrollPolicy:
    direction: Literal["down", "up", "left", "right"] = "down"
    max_swipes: int = 4


@dataclass(frozen=True)
class SemanticSlotContract:
    role: str
    intent: str
    must_be_enabled: bool = True
    scroll_policy: SpatialScrollPolicy | None = None


@dataclass(frozen=True)
class BindingContext(Generic[TDriver]):
    traits: RuntimeTraits
    posture: ExecutionPosture
    driver: TDriver


@dataclass(frozen=True)
class IntentBinding(Generic[TIn, TOut, TDriver]):
    intent: IntentContract[TIn, TOut]
    transport: TransportKind
    traits: TraitPredicate
    execute_fn: Callable[[BindingContext[TDriver], TIn], TOut]
    sync_barrier_fn: Callable[[BindingContext[TDriver], TOut], None] | None = None


@dataclass(frozen=True)
class IntentInterceptor(Generic[TIn, TOut, TDriver]):
    intent: IntentContract[TIn, TOut]
    traits: TraitPredicate
    transport: TransportKind | None = None
    before_fn: Callable[[BindingContext[TDriver], TIn], None] | None = None
    after_fn: Callable[[BindingContext[TDriver], TIn, TOut], TOut | None] | None = None


def _score_predicate(pred: TraitPredicate, active: RuntimeTraits) -> tuple[bool, int, int]:
    matched_keys = 0
    weight = 0

    for axis in ("brand", "platform", "locale", "tier", "viewport"):
        expected = getattr(pred, axis)
        if expected is not None:
            if getattr(active, axis) != expected:
                return (False, 0, 0)
            matched_keys += 1
            weight += AXIS_WEIGHTS[axis]

    if pred.flags:
        if not pred.flags.issubset(active.flags):
            return (False, 0, 0)
        matched_keys += len(pred.flags)
        weight += AXIS_WEIGHTS["flag"] * len(pred.flags)

    return (True, matched_keys, weight)


class IcmRegistry(Generic[TDriver]):
    def __init__(self) -> None:
        self._bindings: list[IntentBinding[Any, Any, TDriver]] = []
        self._interceptors: list[IntentInterceptor[Any, Any, TDriver]] = []

    def register(self, binding: IntentBinding[TIn, TOut, TDriver]) -> None:
        for existing in self._bindings:
            if (
                existing.intent.name == binding.intent.name
                and existing.transport == binding.transport
                and existing.traits == binding.traits
            ):
                raise ValueError(
                    f"Ambiguous ICM binding for '{binding.intent.name}' on '{binding.transport}'"
                )
        self._bindings.append(binding)

    def register_interceptor(self, interceptor: IntentInterceptor[TIn, TOut, TDriver]) -> None:
        self._interceptors.append(interceptor)

    def supports(
        self,
        intent: IntentContract[Any, Any],
        traits: RuntimeTraits,
        allowed_transports: tuple[TransportKind, ...] = ("ui",),
    ) -> bool:
        return len(self._candidates(intent, traits, "TARGET", allowed_transports)) > 0

    def execute(
        self,
        intent: IntentContract[TIn, TOut],
        ctx: BindingContext[TDriver],
        payload: TIn,
        locked_transport: TransportKind | None = None,
    ) -> tuple[TOut, TransportKind]:
        allowed: tuple[TransportKind, ...] | None = (
            (locked_transport,)
            if locked_transport
            else (("ui",) if ctx.posture == "TARGET" else None)
        )
        candidates = self._candidates(intent, ctx.traits, ctx.posture, allowed)
        if not candidates:
            raise LookupError(
                f"No ICM binding for '{intent.name}' [posture={ctx.posture}] under {ctx.traits}"
            )
        winning = candidates[0]
        interceptors = self._matching_interceptors(intent, ctx.traits, winning.transport)

        for ic in interceptors:
            if ic.before_fn is not None:
                ic.before_fn(ctx, payload)

        output: TOut = winning.execute_fn(ctx, payload)

        for ic in interceptors:
            if ic.after_fn is not None:
                updated = ic.after_fn(ctx, payload, output)
                if updated is not None:
                    output = updated

        if ctx.posture == "SETUP" and winning.transport != "ui" and winning.sync_barrier_fn:
            winning.sync_barrier_fn(ctx, output)

        return (output, winning.transport)

    def _candidates(
        self,
        intent: IntentContract[Any, Any],
        traits: RuntimeTraits,
        posture: ExecutionPosture,
        allowed_transports: tuple[TransportKind, ...] | None,
    ) -> list[IntentBinding[Any, Any, TDriver]]:
        table = SETUP_PRIORITY if posture == "SETUP" else TARGET_PRIORITY
        scored: list[tuple[tuple[int, int, int], IntentBinding[Any, Any, TDriver]]] = []

        for b in self._bindings:
            if b.intent.name != intent.name:
                continue
            if allowed_transports and b.transport not in allowed_transports:
                continue
            ok, keys, weight = _score_predicate(b.traits, traits)
            if not ok:
                continue
            tp = table[b.transport]
            sort_key = (tp, keys, weight) if posture == "SETUP" else (keys, weight, tp)
            scored.append((sort_key, b))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [b for _, b in scored]

    def _matching_interceptors(
        self,
        intent: IntentContract[Any, Any],
        traits: RuntimeTraits,
        active_transport: TransportKind,
    ) -> list[IntentInterceptor[Any, Any, TDriver]]:
        matched: list[tuple[int, IntentInterceptor[Any, Any, TDriver]]] = []
        for ic in self._interceptors:
            if ic.intent.name != intent.name:
                continue
            if ic.transport is not None and ic.transport != active_transport:
                continue
            ok, _, weight = _score_predicate(ic.traits, traits)
            if ok:
                matched.append((weight, ic))
        matched.sort(key=lambda pair: pair[0])
        return [ic for _, ic in matched]
