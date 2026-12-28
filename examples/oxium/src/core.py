"""
Intent Contract Model (ICM) — Hardened Zero-Dependency Python Reference Kernel (ADR-0001..0007).
Supports pytest, Oxium (oxium-py), Playwright-Python, Appium, Selenium, and Robot Framework.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Generic, Literal, TypeVar

TIn = TypeVar("TIn")
TOut = TypeVar("TOut")
TOk = TypeVar("TOk")
TRej = TypeVar("TRej")
TDriver = TypeVar("TDriver")

TransportKind = Literal["seed", "api", "ui"]
PlatformKind = Literal["web", "android", "ios"]
ViewportKind = Literal["desktop", "mobile", "tablet"]
ExecutionPosture = Literal["SETUP", "TARGET"]
SafeLocatorStrategy = Literal["testId", "role", "label", "id"]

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

SAFE_STRATEGIES: frozenset[str] = frozenset({"testId", "role", "label", "id"})
UNSAFE_CODE_RE = re.compile(r"[\r\n\x00]|javascript:|<script|=>|\bfunction\b|\beval\s*\(|\bexec\s*\(", re.I)
DEFAULT_NOISE_RES = (
    re.compile(r"/analytics\b", re.I),
    re.compile(r"/telemetry\b", re.I),
    re.compile(r"/sentry\b", re.I),
    re.compile(r"/rum\b", re.I),
    re.compile(r"/heartbeat\b", re.I),
)


class PreconditionViolationError(RuntimeError):
    def __init__(self, intent_name: str, missing: tuple[str, ...], active: tuple[str, ...]) -> None:
        super().__init__(
            f"PreconditionViolationError: Intent '{intent_name}' requires {list(missing)}, "
            f"active StateLedger={list(active)}."
        )
        self.intent_name = intent_name
        self.missing = missing


class PatchSecurityError(ValueError):
    pass


class IcmAttributionError(RuntimeError):
    def __init__(
        self,
        source: Literal["binding", "interceptor"],
        component_id: str,
        phase: str,
        matched_traits: TraitPredicate,
        cause: BaseException,
    ) -> None:
        super().__init__(
            f"[ICM {source.upper()} FAULT] {component_id} during '{phase}' "
            f"(traits={matched_traits}): {cause}"
        )
        self.source = source
        self.component_id = component_id
        self.phase = phase
        self.matched_traits = matched_traits
        self.__cause__ = cause


@dataclass(frozen=True)
class RuntimeTraits:
    platform: PlatformKind = "web"
    viewport: ViewportKind = "desktop"
    brand: str | None = None
    locale: str | None = None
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
class DomainOutcome(Generic[TOk, TRej]):
    status: Literal["ok", "rejected"]
    value: TOk | None = None
    code: TRej | None = None
    message: str | None = None


def ok_outcome(value: TOk) -> DomainOutcome[TOk, Any]:
    return DomainOutcome(status="ok", value=value)


def rejected_outcome(code: TRej, message: str | None = None) -> DomainOutcome[Any, TRej]:
    return DomainOutcome(status="rejected", code=code, message=message)


@dataclass(frozen=True)
class IntentContract(Generic[TIn, TOut]):
    name: str
    description: str
    preconditions: tuple[str, ...] = ()
    postconditions: tuple[str, ...] = ()
    invalidates: tuple[str, ...] = ()
    input_schema: dict[str, Any] | None = None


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
class LocatorDescriptorAst:
    strategy: SafeLocatorStrategy
    value: str
    name: str | None = None
    exact: bool = False


@dataclass(frozen=True)
class DeclarativeSlotPatch:
    facet: str
    slot: str
    locator: LocatorDescriptorAst
    traits: TraitPredicate = field(default_factory=TraitPredicate)
    schema_version: int = 1


def validate_declarative_patch(patch: DeclarativeSlotPatch) -> DeclarativeSlotPatch:
    if patch.schema_version != 1:
        raise PatchSecurityError(f"Unsupported schema_version: {patch.schema_version}")
    loc = patch.locator
    if loc.strategy not in SAFE_STRATEGIES:
        raise PatchSecurityError(f"Disallowed locator strategy: {loc.strategy}")
    if not loc.value or not loc.value.strip() or len(loc.value) > 256:
        raise PatchSecurityError("Locator value must be non-empty and <= 256 chars")
    if UNSAFE_CODE_RE.search(loc.value) or (loc.name and UNSAFE_CODE_RE.search(loc.name)):
        raise PatchSecurityError("Rejected unsafe code/control tokens in declarative locator AST")
    return patch


class HealVerifyLockCoordinator:
    def __init__(self) -> None:
        self._cache: dict[tuple[str, str, str], LocatorDescriptorAst] = {}
        self._committed: list[DeclarativeSlotPatch] = []

    def resolve_deduplicated(
        self,
        facet: str,
        slot: str,
        structural_hash: str,
        resolver_fn: Callable[[], tuple[LocatorDescriptorAst, int]],
    ) -> LocatorDescriptorAst:
        key = (facet, slot, structural_hash)
        if key not in self._cache:
            locator, count = resolver_fn()
            if count != 1:
                raise RuntimeError(
                    f"HealVerifyLock cardinality violation for {facet}.{slot}: expected 1, got {count}"
                )
            validate_declarative_patch(DeclarativeSlotPatch(facet=facet, slot=slot, locator=locator))
            self._cache[key] = locator
        return self._cache[key]

    def commit_verified_patch(self, patch: DeclarativeSlotPatch) -> None:
        self._committed.append(validate_declarative_patch(patch))

    @property
    def committed_patches(self) -> tuple[DeclarativeSlotPatch, ...]:
        return tuple(self._committed)


@dataclass(frozen=True)
class CausalProtocolRecord:
    method: str
    url: str
    status: int
    semantic_ok: bool
    operation_name: str | None = None
    error_code: str | None = None
    trace_id: str | None = None
    body: Any = None


def classify_protocol_exchange(
    method: str,
    url: str,
    status: int,
    request_body: Any = None,
    response_body: Any = None,
    trace_id: str | None = None,
) -> CausalProtocolRecord | None:
    if method.upper() == "OPTIONS":
        return None
    if any(rx.search(url) for rx in DEFAULT_NOISE_RES):
        return None

    op_name: str | None = None
    if isinstance(request_body, dict) and isinstance(request_body.get("operationName"), str):
        op_name = request_body["operationName"]

    semantic_ok = 200 <= status < 400
    error_code: str | None = None

    if isinstance(response_body, dict):
        errors = response_body.get("errors")
        if isinstance(errors, list) and len(errors) > 0:
            semantic_ok = False
            first = errors[0] if isinstance(errors[0], dict) else {}
            ext = first.get("extensions") if isinstance(first.get("extensions"), dict) else {}
            error_code = ext.get("code") or first.get("message") or "GRAPHQL_ERROR"
        elif not semantic_ok and isinstance(response_body.get("code"), str):
            error_code = response_body["code"]

    return CausalProtocolRecord(
        method=method.upper(),
        url=url,
        status=status,
        semantic_ok=semantic_ok,
        operation_name=op_name,
        error_code=error_code,
        trace_id=trace_id,
        body=response_body,
    )


@dataclass(frozen=True)
class TransitionEvidence(Generic[TOut]):
    intent_name: str
    posture: ExecutionPosture
    transport_used: TransportKind
    output: TOut
    causal_requests: tuple[CausalProtocolRecord, ...] = ()
    console_faults: tuple[str, ...] = ()
    checkpoints_visited: tuple[str, ...] = ()
    duration_ms: float = 0.0


@dataclass(frozen=True)
class BindingContext(Generic[TDriver]):
    traits: RuntimeTraits
    posture: ExecutionPosture
    driver: TDriver
    shard_namespace: str = "worker-0"
    _checkpoint_fn: Callable[[str], None] = field(default=lambda _name: None, repr=False)

    def checkpoint(self, name: str) -> None:
        self._checkpoint_fn(name)


@dataclass(frozen=True)
class IntentBinding(Generic[TIn, TOut, TDriver]):
    intent: IntentContract[TIn, TOut]
    transport: TransportKind
    traits: TraitPredicate
    execute_fn: Callable[[BindingContext[TDriver], TIn], TOut]
    binding_id: str | None = None
    sync_barrier_fn: Callable[[BindingContext[TDriver], TOut], None] | None = None
    compensate_fn: Callable[[BindingContext[TDriver], TOut], None] | None = None


@dataclass(frozen=True)
class IntentInterceptor(Generic[TIn, TOut, TDriver]):
    interceptor_id: str
    intent: IntentContract[TIn, TOut]
    traits: TraitPredicate
    transport: TransportKind | None = None
    checkpoints: dict[str, Callable[[BindingContext[TDriver], TIn], None]] = field(
        default_factory=dict
    )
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

    @property
    def registered_bindings(self) -> tuple[IntentBinding[Any, Any, TDriver], ...]:
        return tuple(self._bindings)

    def register(self, binding: IntentBinding[TIn, TOut, TDriver]) -> IcmRegistry[TDriver]:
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
        return self

    def register_interceptor(
        self, interceptor: IntentInterceptor[TIn, TOut, TDriver]
    ) -> IcmRegistry[TDriver]:
        self._interceptors.append(interceptor)
        return self

    def supports(
        self,
        intent: IntentContract[Any, Any],
        traits: RuntimeTraits,
        allowed_transports: tuple[TransportKind, ...] = ("ui",),
    ) -> bool:
        return len(self._candidates(intent, traits, "TARGET", allowed_transports)) > 0

    def resolve(
        self,
        intent: IntentContract[TIn, TOut],
        traits: RuntimeTraits,
        posture: ExecutionPosture,
        locked_transport: TransportKind | None = None,
    ) -> IntentBinding[TIn, TOut, TDriver]:
        allowed: tuple[TransportKind, ...] | None = (
            (locked_transport,)
            if locked_transport
            else (("ui",) if posture == "TARGET" else None)
        )
        candidates = self._candidates(intent, traits, posture, allowed)
        if not candidates:
            raise LookupError(
                f"No ICM binding for '{intent.name}' [posture={posture}] under {traits}"
            )
        return candidates[0]

    def execute_detailed(
        self,
        intent: IntentContract[TIn, TOut],
        traits: RuntimeTraits,
        posture: ExecutionPosture,
        driver: TDriver,
        payload: TIn,
        shard_namespace: str = "worker-0",
        locked_transport: TransportKind | None = None,
    ) -> tuple[TOut, TransportKind, IntentBinding[TIn, TOut, TDriver], tuple[str, ...], BindingContext[TDriver]]:
        winning = self.resolve(intent, traits, posture, locked_transport)
        interceptors = self._matching_interceptors(intent, traits, winning.transport)
        visited: list[str] = []

        def run_checkpoint(cp_name: str) -> None:
            visited.append(cp_name)
            for ic in interceptors:
                hook = ic.checkpoints.get(cp_name)
                if hook is not None:
                    try:
                        hook(ctx, payload)
                    except BaseException as exc:
                        raise IcmAttributionError(
                            "interceptor", ic.interceptor_id, f"checkpoint:{cp_name}", ic.traits, exc
                        ) from exc

        ctx = BindingContext(
            traits=traits,
            posture=posture,
            driver=driver,
            shard_namespace=shard_namespace,
            _checkpoint_fn=run_checkpoint,
        )

        for ic in interceptors:
            if ic.before_fn is not None:
                try:
                    ic.before_fn(ctx, payload)
                except BaseException as exc:
                    raise IcmAttributionError(
                        "interceptor", ic.interceptor_id, "before", ic.traits, exc
                    ) from exc

        try:
            output: TOut = winning.execute_fn(ctx, payload)
        except IcmAttributionError:
            raise
        except BaseException as exc:
            bid = winning.binding_id or f"{intent.name}[{winning.transport}]"
            raise IcmAttributionError("binding", bid, "execute", winning.traits, exc) from exc

        for ic in interceptors:
            if ic.after_fn is not None:
                try:
                    updated = ic.after_fn(ctx, payload, output)
                    if updated is not None:
                        output = updated
                except BaseException as exc:
                    raise IcmAttributionError(
                        "interceptor", ic.interceptor_id, "after", ic.traits, exc
                    ) from exc

        if posture == "SETUP" and winning.transport != "ui" and winning.sync_barrier_fn:
            winning.sync_barrier_fn(ctx, output)

        return (output, winning.transport, winning, tuple(visited), ctx)

    def execute(
        self,
        intent: IntentContract[TIn, TOut],
        ctx: BindingContext[TDriver],
        payload: TIn,
        locked_transport: TransportKind | None = None,
    ) -> tuple[TOut, TransportKind]:
        out, transport, _, _, _ = self.execute_detailed(
            intent,
            ctx.traits,
            ctx.posture,
            ctx.driver,
            payload,
            ctx.shard_namespace,
            locked_transport,
        )
        return (out, transport)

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


class IcmSession(Generic[TDriver]):
    def __init__(
        self,
        registry: IcmRegistry[TDriver],
        traits: RuntimeTraits,
        driver: TDriver,
        shard_namespace: str = "worker-0",
        coordinator: HealVerifyLockCoordinator | None = None,
    ) -> None:
        self._registry = registry
        self._traits = traits
        self._driver = driver
        self._shard = shard_namespace
        self._coordinator = coordinator
        self._state_ledger: set[str] = set()
        self._saga_stack: list[Callable[[], None]] = []
        self._staged_patches: dict[int, list[DeclarativeSlotPatch]] = {}
        self._active_step_patches: list[DeclarativeSlotPatch] = []
        self._flight_log: list[dict[str, Any]] = []

    @property
    def active_states(self) -> tuple[str, ...]:
        return tuple(sorted(self._state_ledger))

    def stage_tentative_patch(self, patch: DeclarativeSlotPatch) -> None:
        self._active_step_patches.append(validate_declarative_patch(patch))

    def setup(self, intent: IntentContract[TIn, TOut], payload: TIn) -> TOut:
        ev = self._dispatch(intent, "SETUP", payload, apply_postconditions=True)
        return ev.output

    def target(
        self,
        intent: IntentContract[TIn, TOut],
        payload: TIn,
        captured_traffic: tuple[CausalProtocolRecord, ...] = (),
        console_faults: tuple[str, ...] = (),
    ) -> TransitionEvidence[TOut]:
        return self._dispatch(
            intent, "TARGET", payload, True, captured_traffic, console_faults
        )

    def target_expect_rejection(
        self,
        intent: IntentContract[TIn, DomainOutcome[TOk, TRej]],
        payload: TIn,
        captured_traffic: tuple[CausalProtocolRecord, ...] = (),
    ) -> TransitionEvidence[DomainOutcome[TOk, TRej]]:
        ev = self._dispatch(intent, "TARGET", payload, False, captured_traffic)
        if ev.output.status != "rejected":
            raise AssertionError(
                f"Expected rejection for '{intent.name}', got status='ok'"
            )
        return ev

    def verify(
        self,
        oracle_fn: Callable[[TransitionEvidence[TOut]], None],
        evidence: TransitionEvidence[TOut],
    ) -> None:
        tentative = self._staged_patches.pop(id(evidence), [])
        oracle_fn(evidence)
        if self._coordinator is not None:
            for p in tentative:
                self._coordinator.commit_verified_patch(p)

    def teardown(self) -> list[BaseException]:
        errors: list[BaseException] = []
        while self._saga_stack:
            undo = self._saga_stack.pop()
            try:
                undo()
            except BaseException as exc:
                errors.append(exc)
        return errors

    def export_failure_forensics(self) -> dict[str, Any]:
        return {
            "shard_namespace": self._shard,
            "traits": self._traits,
            "final_state_ledger": self.active_states,
            "timeline": list(self._flight_log),
        }

    def _dispatch(
        self,
        intent: IntentContract[TIn, TOut],
        posture: ExecutionPosture,
        payload: TIn,
        apply_postconditions: bool,
        captured_traffic: tuple[CausalProtocolRecord, ...] = (),
        console_faults: tuple[str, ...] = (),
    ) -> TransitionEvidence[TOut]:
        missing = tuple(p for p in intent.preconditions if p not in self._state_ledger)
        if missing:
            raise PreconditionViolationError(intent.name, missing, self.active_states)

        self._active_step_patches = []
        t0 = time.perf_counter()
        try:
            output, transport, winning, visited, bound_ctx = self._registry.execute_detailed(
                intent, self._traits, posture, self._driver, payload, self._shard
            )
        except BaseException:
            self._active_step_patches = []
            raise

        if winning.compensate_fn is not None:
            comp = winning.compensate_fn
            self._saga_stack.append(lambda c=comp, b=bound_ctx, o=output: c(b, o))

        is_rejected = isinstance(output, DomainOutcome) and output.status == "rejected"
        if apply_postconditions and not is_rejected:
            for inv in intent.invalidates:
                self._state_ledger.discard(inv)
            for post in intent.postconditions:
                self._state_ledger.add(post)

        evidence = TransitionEvidence(
            intent_name=intent.name,
            posture=posture,
            transport_used=transport,
            output=output,
            causal_requests=captured_traffic,
            console_faults=console_faults,
            checkpoints_visited=visited,
            duration_ms=(time.perf_counter() - t0) * 1000.0,
        )

        if self._active_step_patches:
            self._staged_patches[id(evidence)] = list(self._active_step_patches)
            self._active_step_patches = []

        self._flight_log.append(
            {
                "intent": intent.name,
                "posture": posture,
                "transport": transport,
                "checkpoints": visited,
                "state_ledger_after": self.active_states,
            }
        )
        return evidence


def diagnose_matrix(
    registry: IcmRegistry[Any],
    matrix_cells: tuple[RuntimeTraits, ...],
    required_intents: tuple[IntentContract[Any, Any], ...],
) -> dict[str, Any]:
    missing: list[tuple[str, RuntimeTraits]] = []
    winners: set[int] = set()

    for cell in matrix_cells:
        for intent in required_intents:
            if not registry.supports(intent, cell, ("ui",)):
                missing.append((intent.name, cell))
            else:
                w = registry.resolve(intent, cell, "TARGET", "ui")
                winners.add(id(w))

    req_names = {i.name for i in required_intents}
    unreachable = [
        b.binding_id or f"{b.intent.name}[ui]"
        for b in registry.registered_bindings
        if b.transport == "ui" and b.intent.name in req_names and id(b) not in winners
    ]
    return {
        "healthy": not missing and not unreachable,
        "missing_targets": missing,
        "unreachable_ui_bindings": unreachable,
    }


def project_intents_to_mcp_tools(
    intents: tuple[IntentContract[Any, Any], ...],
) -> list[dict[str, Any]]:
    tools: list[dict[str, Any]] = []
    for intent in intents:
        schema = intent.input_schema or {"type": "object"}
        tools.append(
            {
                "name": f"icm_setup_{intent.name}",
                "description": f"[SETUP] {intent.description}",
                "inputSchema": schema,
            }
        )
        tools.append(
            {
                "name": f"icm_target_{intent.name}",
                "description": f"[TARGET] {intent.description}",
                "inputSchema": schema,
            }
        )
    return tools
