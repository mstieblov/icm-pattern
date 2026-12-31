# ADR-0005: Discriminated Domain Outcomes, Active State Ledger, and LIFO Saga Compensation

* **Status:** Accepted
* **Context:** Hardening `ICM` for negative/rejection test paths, precondition ordering enforcement, and parallel CI shard isolation

---

## Problems

1. **Happy-Path Contract Bias:** Modeling `IntentContract<TIn, TOut>` solely for successful transitions forces negative business tests (expired cards, sanctioned IBANs, inventory exhaustion) into `try/catch` blocks inside test files, bypassing `TransitionEvidence` and Causal Oracles.
2. **Passive Preconditions:** Declaring `preconditions: ['CartPopulated']` without runtime state tracking permits out-of-order test authoring errors to fail late with obscure DOM timeouts instead of failing immediately at step dispatch.
3. **Parallel Shard State Pollution:** Across 32–128 parallel CI workers sharing staging tenants, mutating `SETUP` steps leak created entities, feature overrides, or inventory locks whenever a mid-test assertion aborts execution.

---

## Decisions

### 1. First-Class Discriminated Domain Outcomes (`DomainOutcome<TOk, TRej>`)
Intents whose domain rules include structured rejections model outcomes explicitly as a discriminated union:

```ts
type DomainOutcome<TOk, TRej = string> =
  | { readonly status: 'ok'; readonly value: TOk }
  | { readonly status: 'rejected'; readonly code: TRej; readonly message?: string };
```

* `flow.target(SubmitOrder, input)` expects `status === 'ok'` and advances `StateLedger` postconditions.
* `flow.targetExpectRejection(SubmitOrder, input)` expects `status === 'rejected'`, seals the **Causal Envelope** normally (capturing expected `402/422` or GraphQL domain rejection payloads), does **not** advance happy-path postconditions, and hands the typed rejection evidence to a **Rejection Oracle**.

### 2. Active Runtime `StateLedger`
Each test runtime maintains a mutable `Set<string>` of established domain state tags:
* Before executing any Intent $i$, the runtime verifies $\text{preconditions}(i) \subseteq \text{StateLedger}$. Missing tags throw `PreconditionViolationError` at millisecond `0` naming the missing state tag and the Intent that required it.
* Upon successful completion (`status === 'ok'`), `postconditions(i)` are merged into `StateLedger` (and any declared `invalidates(i)` tags, such as `CartPopulated` after `OrderConfirmed`, are removed).

### 3. Worker Shard Isolation & LIFO Saga Compensation Stack
* Every `BindingExecutionContext` carries a deterministic `shardNamespace` (`worker-${workerIndex}-${runId}`) for collision-free entity naming and idempotency keys.
* Every `IntentBinding` may declare `compensate(ctx, output)`. Whenever `execute()` succeeds, its bound compensation closure is pushed onto a test-scoped **LIFO Saga Stack**.
* During test teardown—**whether the test passed, failed, or timed out mid-flow**—the runtime unwinds the Saga stack in strict reverse (`LIFO`) order, aggregating any teardown faults without masking the primary test failure.
