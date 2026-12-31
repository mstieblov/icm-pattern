# Intent Contract Model (`ICM`) — Normative Specification (`v1.0-draft`)

This document is the **single normative source of truth** for the Intent Contract Model (`ICM`). Historical rationale and trade-offs live in [`docs/adr/`](../docs/adr/); whenever an older ADR conflicts with this document, **this specification takes precedence**.

Key words **MUST**, **MUST NOT**, **SHOULD**, and **MAY** are used as normative requirements.

---

## 1. Architecture Boundary: Core vs. Extensions

Keep implementations small. Only **Core** is required for conformance.

| Layer | Components |
| :--- | :--- |
| **Core (Required)** | `Intent`, `Facet`, `Binding`, `Oracle`, `Runtime` (`setup` / `target` / `verify`), `StateLedger`, canonical errors |
| **Extensions (Optional)** | Interceptors & checkpoints, Matrix Doctor, Flight Recorder, Agentic Tier-2/3 recovery, MCP projection, Visual/a11y adapters |

---

## 2. Core Primitives

* **`Intent`:** A pure, driver-agnostic contract defining typed `input`, typed `output` (or discriminated `ok | rejected` outcome), optional `preconditions`, `postconditions`, `invalidates`, and optional `setupOnly: true`. An `Intent` **MUST NOT** contain UI selectors or driver imports.
* **`Facet`:** A small, stateless encapsulation of one UI region and its element locators. A `Facet` **MUST NOT** store cross-test session state or chain multi-screen journeys.
* **`Binding`:** A strategy implementing an `Intent` for a declared `transport` (`seed | api | ui`) and `traits` predicate. Multiple `Binding`s **MAY** implement the same `Intent`.
* **`Oracle`:** A standalone verifier evaluating `TransitionEvidence` (surface state, causal protocol records, runtime faults). An `Oracle` **MUST** assert a verifiable post-action outcome—not merely the absence of thrown exceptions.
* **`Runtime` / `Session`:** Orchestrates resolution, precondition checks, execution posture (`SETUP` vs. `TARGET`), evidence capture, Oracle verification, and teardown. Sessions **MUST** be isolated with unique `shardNamespace` / correlation identifiers.

---

## 3. Deterministic Binding Resolution

```text
resolve(intent, runtimeContext, allowedTransports, registry) -> Binding | ResolutionError
```

A conforming resolver **MUST**:

1. **Filter** to bindings matching `intent` and `transport ∈ allowedTransports`.
   * For `TARGET`, `allowedTransports` **MUST** default to `['ui']` unless explicitly locked by the caller.
   * For `SETUP`, the resolver **SHOULD** prefer faster compatible transports (`seed > api > ui`).
2. **Match traits:** A binding is compatible iff every scalar key in `binding.traits` equals the corresponding key in `runtimeContext` and `binding.traits.flags ⊆ runtimeContext.flags`.
3. **Compare by strict subset dominance:** Predicate $A$ strictly dominates $B$ iff every constraint in $B$ is present in $A$ with equal value (and $B.\text{flags} \subseteq A.\text{flags}$) with at least one additional constraint in $A$.
4. **Reject ambiguity:** If two or more maximal compatible **primary `Binding`s** are incomparable (neither strictly dominates the other), the resolver **MUST** throw `AmbiguityError` (`AMBIGUOUS_BINDING`). Arbitrary scalar bit-weights **MUST NOT** silently resolve incomparable primary overrides.
5. **Reject missing bindings:** If zero compatible bindings remain, the resolver **MUST** throw `MissingBindingError` (`MISSING_BINDING`).

---

## 4. Execution State Machine

Each Intent execution **MUST** follow this lifecycle:

```text
CREATED -> RESOLVING -> VALIDATING -> EXECUTING -> VERIFYING -> COMMITTED
```

Terminal states:

| Terminal State | Meaning | Effect on `StateLedger` | Safe to Auto-Retry? |
| :--- | :--- | :--- | :--- |
| **`SUCCEEDED`** | Executed and verified (`status: 'ok'`) | Apply `invalidates`, then `postconditions` | N/A |
| **`REJECTED`** | Expected domain rejection via `targetExpectRejection()` | Leave ledger **CLEAN** (no happy-path tags) | N/A |
| **`FAILED`** | Confirmed failure (precondition miss, Oracle fail, confirmed `4xx/5xx` rejection) | Mark **`TAINTED`** if execution started | Only if idempotent |
| **`ABORTED`** | Cancelled / disconnected before completion | Mark **`TAINTED`** | Only if not yet dispatched |
| **`INDETERMINATE`** | Transport dropped or timed out *after* dispatch; server outcome unknown | Mark **`TAINTED`** | **MUST NOT** auto-retry non-idempotent actions |

---

## 5. `SETUP` / `TARGET`, Cleanup & State Integrity

* **Fast-Setup Blind Spot:** Every user-facing `Intent` (not marked `setupOnly: true`) invoked via `SETUP` anywhere in a suite **MUST** have at least one dedicated `TARGET` test invocation.
* **Client Synchronization Barrier:** A non-UI `SETUP` binding (`seed` / `api`) that mutates state observed by a downstream UI step **SHOULD** execute a `syncBarrier` (e.g., pre-mount cookie seed, route navigation, deep-link) so client and server state remain observationally equivalent.
* **Cleanup vs. Compensation:** Distinguish four teardown actions: *resource cleanup* (delete temp files/sessions), *compensation* (reverse a completed domain step), *transaction rollback* (DB abort), and *best-effort teardown*. A completed external mutation (such as a settled payment) **MUST NOT** be assumed reversible.
* **Pre-boundary Registration:** Side-effecting bindings **MUST** register cleanup **before** the risky mutation boundary via `registerCleanup(fn)`. Registered cleanups **MUST** be idempotent (e.g., tolerate `404`) and execute in strict **LIFO** order even when execution partially fails or the ledger is `TAINTED`.
* **Taint Propagation:** While `StateLedger` is `TAINTED`, subsequent `setup()`/`target()` calls **MUST** fail fast with `TaintedStateLedgerError`. LIFO teardown **MUST** still run.

---

## 6. Extension: Interceptors & Checkpoints

When checkpoints are supported:
1. Valid checkpoint names **MUST** be declared statically; interceptors referencing an undeclared name **MUST** fail with `UnknownCheckpointError`.
2. Interceptors **MUST** treat `input` and `output` as immutable (additive UI side effects only). Payload rewriting belongs in a dedicated `Binding` (`InterceptorMutationError` if violated).
3. Multiple compatible interceptors on the same checkpoint **MUST** execute in canonical order: **strict subset dominance (outer → inner) → ascending numeric `order` → lexicographical `id`**.

---

## 7. Extension: AI Recovery Permission Model

When Tier-2/Tier-3 agentic drift recovery is enabled, the core invariant is: **an AI agent MUST NOT modify the criteria by which its own recovery is evaluated.**

| Operation | Permission |
| :--- | :--- |
| Inspect accessibility / UI digest snapshot | Allowed |
| Inspect locator candidates | Allowed |
| Suggest alternative locator (`LocatorDescriptor` AST) | Allowed |
| Swap locator in memory for the current trial | Restricted (bounded budget) |
| Bypass disabled or missing `TARGET` control | **Forbidden** |
| Change business input or expected outcome | **Forbidden** |
| Modify `Oracle` or `Intent` contract | **Forbidden** |
| Emit raw executable code in `.icm.patch` | **Forbidden** |
| Auto-commit `.icm.patch` to default branch | **Forbidden** (PR proposal only) |

A staged `.icm.patch` **MAY** be promoted as a human-reviewed PR proposal **only if** (a) the Oracle passes, (b) candidate cardinality is `1`, and (c) a **verifiable causal delta** occurred (backend mutation, `StateLedger` transition, or distinct post-action UI state—including expected rejection UI).

---

## 8. Canonical Error Taxonomy

| Error Code | Trigger |
| :--- | :--- |
| `AMBIGUOUS_BINDING` | Incomparable overlapping primary `Binding`s match the same `(intent, cell, allowedTransports)` |
| `MISSING_BINDING` | No compatible `Binding` exists |
| `PRECONDITION_VIOLATION` | Required `StateLedger` tag is missing |
| `TAINTED_STATE_LEDGER` | Step invoked after an unexpected failure tainted the session |
| `UNKNOWN_CHECKPOINT` | Interceptor attached to an undeclared checkpoint |
| `INTERCEPTOR_MUTATION` | Interceptor attempted to rewrite immutable `input`/`output` |
| `PATCH_SECURITY_VIOLATION` | Patch AST used disallowed strategy, code tokens, or control characters |
| `PRODUCT_DEFECT_SUSPECTED` | `TARGET` control missing or disabled in snapshot after spatial discovery exhausted |
| `INDETERMINATE_OUTCOME` | Response lost after dispatch; side-effect outcome unknown |
