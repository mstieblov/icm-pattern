# ADR-0008: Hardening Invariants — Subset-Dominance Resolution, Non-Mutating Checkpoints, Causal-Delta Patching, and State-Integrity Semantics

* **Status:** Accepted
* **Amends / Supersedes:**
  * `ADR-0001` (*Specificity Resolution Algorithm*, Steps 2–3) — replaces silent equal-key weight tie-breaking with subset-dominance & `AmbiguityError`.
  * `ADR-0004` (*Decision 1*: power-of-two scalar weights; *Decision 2*: interceptor payload mutability & ordering) — removes scalar bit-weights from primary binding selection and clarifies interceptor immutability/order.
  * `ADR-0005` (*Decision 2*: `StateLedger` taint; *Decision 3*: pre-boundary `registerCleanup`).
  * `ADR-0006` (*Decision 3*: causal-delta sufficiency & PR-only patch promotion).
  * `ADR-0007` (*Decision 2*: static checkpoint declarations; *Decision 3*: Fast-Setup Blind Spot coverage check).

---

## 1. Trait Resolution & `AmbiguityError` (Primary Bindings Only)

Weighted axis tie-breaking (`flag > brand > platform > locale > tier > viewport`) is deterministic, but not intuitive when two predicates overlap without one containing the other (for example, `{ brand: 'B', locale: 'de-DE' }` vs. `{ brand: 'B', flags: ['v3'] }` on a cell matching both).

### Normative Rule
* Evaluate compatibility *after* filtering by `(intent, cell, allowedTransports)` so an `api` binding for `SETUP` never collides with a `ui` binding for `TARGET`.
* Predicate $A$ **strictly dominates** $B$ iff every constraint in $B$ is present in $A$ with equal value (and $B.\text{flags} \subseteq A.\text{flags}$), with at least one additional constraint in $A$.
* If two compatible **primary `IntentBinding`s** are **incomparable** (neither strictly dominates the other), the registry **MUST fail with `AmbiguityError`** at design time (and as a runtime fallback for unenumerated cells). Resolve the conflict with an explicit combined predicate (e.g., `{ brand: 'B', locale: 'de-DE', flags: ['v3'] }`).
* **Scope:** `AmbiguityError` applies strictly to winner-take-all primary bindings—**not** to orthogonal interceptors, which are meant to compose together on the same cell.

---

## 2. Constrained, Non-Mutating Checkpoint Interceptors

Named mid-flow checkpoints prevent inheritance bloat, but unconstrained interceptors turn into hidden AOP control flow.

### Normative Rules
1. **Static declaration:** Intents/Bindings declare valid checkpoint names statically so the matrix checker catches misspelled or orphaned interceptors at boot time.
2. **Immutable payloads:** Checkpoints (and `before`/`after` lifecycle hooks) receive **read-only `input`/`output` views** and perform **additive side effects only** (e.g., checking a consent box, dismissing a modal, completing a regional step). If a variant changes the contract payload, register a dedicated `Binding` instead.
3. **Canonical ordering:** Multiple compatible interceptors attached to the same checkpoint execute in deterministic order:
   1. Strict subset dominance (outer / less specific $\rightarrow$ inner / more specific)
   2. Explicit numeric `order` (ascending)
   3. Lexicographical `id` tie-break
4. **Static explainability:** Matrix tooling should be able to print the expanded execution plan for any cell (`step -> [checkpoint: A, B] -> submit`) without running a browser or device.

---

## 3. Closing the Fast-Setup Blind Spot

Offloading preconditions to `api` / `seed` creates a structural gap: if an `Intent` is only ever called via `SETUP`, its real UI path can silently break.

### Normative Rule
* Every user-facing `Intent` (i.e., not marked `setupOnly: true`, and not explicitly bound to `UnsupportedCapability` for that cell) that is invoked via `setup()` anywhere in the suite **MUST** have at least one dedicated `target()` test invocation in the test manifest.
* Infra-only helpers (`SeedTenant`, `MintTestToken`) opt out explicitly with `setupOnly: true`.

---

## 4. Oracle Strength in Heal-Verify-Lock

Anti-masking and Heal-Verify-Lock are only as strong as the Oracle verifying the step. A vacuous check (`expect(page).not.toThrow()` or URL-only assertions) still hides defects.

### Normative Rules
1. **Verifiable causal delta:** A staged `.icm.patch` may be promoted **only** when the Oracle passes **AND** a causal delta occurred as a result of the action:
   * A backend mutation / expected protocol exchange, **or**
   * A `StateLedger` transition, **or**
   * A distinct post-action UI state (covering read-only intents like `SearchProduct` and expected negative outcomes in `targetExpectRejection()`, as well as offline/mocked component tests).
2. **Human-reviewed PR proposal only:** Emitted `.icm.patch` artifacts are **PR proposals**, never silent auto-commits to `main`—a changed `testId` or ARIA `role` may signal an unintended accessibility or contract regression.

---

## 5. Partial Failure, Pre-Boundary Cleanup, and `StateLedger` Taint

Pushing `compensate()` onto the LIFO stack only *after* `execute()` returns leaks backend state whenever `execute()` creates an entity and then throws mid-way or during `syncBarrier()`.

### Normative Rules
1. **Pre-boundary cleanup registration:** Bindings that allocate or mutate external resources **MUST** register cleanup **before** the risky boundary via `ctx.registerCleanup(fn)`.
2. **Idempotent cleanup:** Because cleanup runs even when a partial failure prevented creation on the server, cleanup callbacks **MUST** be idempotent (e.g., tolerate `404` / already-absent resources).
3. **`TAINTED` ledger state:**
   * Any unexpected failure in `setup()` or `target()` marks the `StateLedger` as **`TAINTED`** so downstream state-dependent steps fail fast instead of assuming stale state still holds.
   * **Expected rejections do NOT taint:** `targetExpectRejection()` returning `status: 'rejected'` is a valid domain outcome and leaves the ledger intact.
   * **Teardown never blocked:** `TAINTED` blocks downstream `setup`/`target` steps, **never** LIFO Saga cleanup.
