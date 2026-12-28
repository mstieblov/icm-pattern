# ADR-0002: Tiered JIT Execution and Anti-Bug-Masking Guardrails

* **Status:** Accepted
* **Context:** Integrating LLM/agentic resilience without runtime CI latency, nondeterminism, or masking production regressions

---

## Problem

Naive "AI self-healing" in UI automation suffers from two fatal defects:
1. **Bug Masking:** When a critical UI control breaks (disabled CTA, missing mandatory compliance checkbox, broken click handler), an unconstrained agent seeks alternative routes (direct URL navigation, secondary entry points) and makes the test pass—**hiding real P0 regressions**.
2. **CI Cost & Latency Tax:** Invoking multimodal LLMs on routine test runs degrades throughput by 10x–50x and introduces probabilistic flakiness.

## Decision

`ICM` adopts a **Three-Tier Just-In-Time (JIT) Execution Engine** governed strictly by the step's execution posture (`SETUP` vs. `TARGET`) and **Semantic Slot Contracts**.

```mermaid
stateDiagram-v2
    [*] --> Tier1: Execute Winning Binding
    Tier1 --> Pass: Locked Locator & Action Succeed
    Tier1 --> GuardrailCheck: Locator Miss / Timeout
    GuardrailCheck --> FailFast: Posture=TARGET & Control Missing/Disabled in ARIA Tree
    GuardrailCheck --> Tier2: Semantic Drift Candidate (Posture=SETUP or Renamed Attribute)
    Tier2 --> FailFast: Semantic Contract Violated
    Tier2 --> Tier3: Valid Semantic Match Resolved
    Tier3 --> Pass: Emit Deterministic .icm.patch for Git Review
```

### Tier 1 — Compiled Deterministic Fast-Path (Default CI)
* Executes locked native driver locators (e.g., Playwright `Locator`).
* **Cost:** `0` LLM tokens, `0ms` AI overhead, 100% deterministic.
* In strict CI mode (`ICM_TIER2=off` or `patch-only`), Tier 1 is the authoritative gate.

### Tier 2 — Guardrailed Agentic Drift Resolution
Invoked **only** when Tier 1 misses and Tier 2 recovery is enabled:
* Inspects a compact structured accessibility tree (`ariaSnapshot`) rather than raw megabyte HTML dumps.
* **Hard Anti-Masking Invariants (`TARGET` posture):**
  1. **No Route Substitution:** The agent may *never* navigate via URL, execute JS clicks bypassing visibility/enabled state, or invoke an alternate business flow.
  2. **Semantic Slot Equivalence:** The candidate element must satisfy every field in `slot.contract` (`role`, semantic `intent`, `mustBeEnabled`, container scope).
  3. **Disabled/Absent = Real Defect:** If no enabled element matching `slot.contract` exists in the current view, Tier 2 **must immediately fail** and classify the failure as `PRODUCT_DEFECT_SUSPECTED`, not `LOCATOR_DRIFT`.

### Tier 3 — Artifact Promotion (Patch Emitter)
*Runtime healing is never silent or permanent.* Whenever Tier 2 recovers from benign drift, Tier 3 serializes a deterministic binding diff (`*.icm.patch`) updating the Tier-1 locator expression so engineers review and commit it once—returning subsequent CI runs to Tier 1 speed.

## Consequences

* **Positive:** Combines native deterministic CI speed with surgical resilience against cosmetic frontend refactors, while mathematically preventing AI from hiding broken product controls.
* **Negative / Trade-off:** Requires Facet authors to attach concise `contract` metadata (`role` + `intent`) to critical Semantic Slots.
