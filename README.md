# Intent Contract Model (`ICM`)

> **From UI Geography (`POM`) to Domain State Contracts (`ICM`).**
> A formally hardened architectural design pattern for large-scale, multi-brand, omnichannel (Web + Native Mobile), and agentic test automation.

---

## Why `ICM` Exists

The **Page Object Model (`POM`)** couples four distinct rates of change inside monolithic screen classes: DOM/view selectors, widget mechanics, multi-brand flow topology, and business invariants. At enterprise scale—and under AI/agentic execution—`POM` collapses across five fronts:

1. **1D OOP inheritance fails** across $N$-dimensional product matrices (`Brand × Platform × Locale × Viewport × Tier × FeatureFlag`), scaling at $O(B \cdot L \cdot P \cdot F)$ instead of behavioral delta $O(F + \Delta)$.
2. **Transport lock-in** forces $k - 1$ precondition steps through slow UI clicks ($(1 - q_{\text{ui}})^k$ compounding flake rate) instead of fast, synchronized protocol hydration.
3. **Reactive & causal blindness** produces `30s locator timeout` symptoms instead of binding UI actions to causal `4xx/5xx` / GraphQL `errors[]` mutations and runtime fault telemetry.
4. **The Agentic Bug-Masking Paradox:** unconstrained AI self-healing routes around missing or disabled primary CTAs, turning P0 outages into green builds.
5. **The Probabilistic CI Tax:** calling LLMs during routine CI runs destroys speed, cost, and determinism.

---

## Architecture Overview (`I · C · R · O`)

```mermaid
flowchart LR
    Spec["Test Scenario (Web & Mobile Shared)"]
    Spec -->|"setup() / target() / targetExpectRejection()"| Ledger["Active StateLedger"]
    Ledger --> I["I · Intent Contract"]
    I -->|"2^k Specificity + Named Checkpoints"| C["C · Context Trait Binding"]
    C -->|"SETUP: seed > api + syncBarrier + LIFO Saga"| Fast["Protocol / Deep-Link Hydration"]
    C -->|"TARGET: locked UI"| UI["Stateless Facets + Spatial Slots + Ambient Guards"]
    Fast --> R["R · Tiered JIT Runtime"]
    UI --> R
    R -->|"Tier 1: 0-Token Native Speed"| Env["Multiplexed Causal Envelope"]
    R -.->|"Tier 2 Dedup -> Declarative AST -> Heal-Verify-Lock"| Env
    Env -->|"Surface + REST/GraphQL + Telemetry"| O["O · Multi-Signal Domain Oracle"]
```

---

## Production Hardening Guarantees

* **Zero-Masking Agentic Safety (`ADR-0002`, `ADR-0006`):** Tier-2 recovery is blocked from substituting routes or bypassing missing/disabled `TARGET` controls, deduplicates concurrent worker misses by `(facet, slot, structuralHash)`, validates patches against a **zero-code declarative Locator AST** (preventing DOM prompt-injection RCE), and commits `.icm.patch` **only after** the Causal Oracle passes (**Heal-Verify-Lock**).
* **Split-Brain & Virtualization Soundness (`ADR-0004`):** Non-UI `SETUP` bindings run mandatory client **`syncBarrier`** hooks ($\mathcal{S}_{\text{api}} \simeq_{\text{obs}} \mathcal{S}_{\text{ui}}$), while mobile slots exhaust bounded **`scrollPolicy`** swipes before defect classification.
* **Negative Flows, Active Preconditions & Parallel Shard Isolation (`ADR-0005`):** First-class `DomainOutcome<TOk, TRej>` (`targetExpectRejection`) eliminates `try/catch` anti-patterns; active `StateLedger` catches missing preconditions at `0ms`; test-scoped **LIFO Saga Stacks** unwind `compensate` hooks automatically across parallel CI shards.
* **GraphQL/Multiplexed Classifiers, Mid-Flow Checkpoints & Static Doctor (`ADR-0007`):** Causal Envelopes classify GraphQL `HTTP 200` `errors[]` payloads and filter analytics noise; named `ctx.checkpoint()` yield points attribute regional interceptor faults accurately; `diagnoseMatrix` catches missing brand coverage at boot time before browsers or mobile simulators launch.

---

## Cross-Ecosystem Fit Matrix

| Stack | Role | `SETUP` Fast-Path | 3-Plane Causal Oracles | Tier-2 Drift Substrate | Fit Tier |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Playwright** | Web Driver & TS Runner | `APIRequestContext` + `storageState` | **3/3 Native** (`response` + `pageerror` + DOM) | `ariaSnapshot()` YAML (~2 KB) | **S-Tier** |
| **Oxium** | Mobile Engine (Rust + Py/TS/Kt) | `open_deep_link` + `NetMock` / REST | **3/3 Native** (`FlatUiNode` + `NetMock` + Perfetto/HAR) | `<5 ms` `FlatUiNode` semantic digest | **S-Tier** |
| **`pytest`** | Polyglot Omnichannel Runner | `httpx` + driver `syncBarrier` | Full (delegates to Oxium / Playwright / BiDi) | Python MCP / schema tool adapter | **S-Tier** |
| **Selenium 4** | Web Driver (BiDi / Classic) | Host HTTP + `addCookie` | **3/3 on BiDi**; 1/3 on W3C Classic | JS ARIA/DOM projection | **A-Tier** |
| **Appium** | Mobile Driver (W3C HTTP) | Host HTTP + `mobile: deepLink` (*saves 15–30s/test*) | 1.5/3 Native (HTTP requires external MITM) | Pruned `page_source` XML $\rightarrow$ YAML | **A-Tier ROI** |
| **Robot Framework** | Keyword ATDD Runner | `Setup Intent` dynamic keyword | `Verify Oracle` dynamic keyword | Transparent via `IcmRobotLibrary` | **A-Tier** |

---

## Repository Index

### 1. Core Specifications (`docs/`)
* [01 — Why the Page Object Model (`POM`) Breaks at Scale](docs/01-why-pom-breaks.md)
* [02 — Core Specification: Intent Contract Model (`ICM`)](docs/02-icm-core-architecture.md)
* [03 — Playwright UI Integration Blueprint](docs/03-playwright-integration.md)

### 2. Scientific Research & Ecosystem Evaluation (`research/`)
* [Research 01 — Formal Mathematical Model, Complexity Bounds, and Split-Brain Proofs](research/01-formal-model-and-complexity.md)
* [Research 02 — Architectural Winnings: 100% UI-Only Mode vs. Multi-Transport Mode](research/02-ui-only-vs-multi-transport-analysis.md)
* [Research 03 — Mobile Physics and `ICM` Architecture for Oxium & Appium](research/03-mobile-architecture-oxium-and-appium.md)
* [Research 04 — Cross-Framework Matrix: Playwright, Selenium BiDi, `pytest`, and Robot Framework](research/04-cross-framework-ecosystem-matrix.md)

### 3. Architecture Decision Records (`docs/adr/`)
* [ADR-0001 — CSS-Like $N$-Dimensional Trait Specificity Over OOP Inheritance](docs/adr/0001-trait-specificity-over-inheritance.md)
* [ADR-0002 — Tiered JIT Execution and Anti-Bug-Masking Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md)
* [ADR-0003 — Causal Envelopes and Multi-Signal Domain Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md)
* [ADR-0004 — Architectural Hardening: Trait Interceptors, Sync Barriers, and Mobile Virtualization](docs/adr/0004-architectural-hardening-composition-sync-and-virtualization.md)
* [ADR-0005 — Discriminated Domain Outcomes, Active State Ledger, and LIFO Saga Compensation](docs/adr/0005-outcomes-state-ledger-and-saga-compensation.md)
* [ADR-0006 — Declarative Patch AST Security, Run-Scoped Deduplication, and Heal-Verify-Lock](docs/adr/0006-patch-ast-security-and-heal-verify-lock.md)
* [ADR-0007 — Multiplexed Protocol Classifiers, Named Checkpoints, Matrix Doctor, and MCP Projection](docs/adr/0007-protocol-classifiers-checkpoints-and-matrix-doctor.md)

### 4. Polyglot Reference Kernels (`reference/`)
* **TypeScript (`reference/ts/`):** [`contracts.ts`](reference/ts/contracts.ts), [`resolver.ts`](reference/ts/resolver.ts), [`runtime.ts`](reference/ts/runtime.ts), [`doctor.ts`](reference/ts/doctor.ts), [`playwright-facet.ts`](reference/ts/playwright-facet.ts), [`resolver.test.ts`](reference/ts/resolver.test.ts), [`hardening.test.ts`](reference/ts/hardening.test.ts)
* **Python (`reference/python/`):** [`icm_core.py`](reference/python/icm_core.py), [`test_icm_core.py`](reference/python/test_icm_core.py)

---

## Verifying Both Reference Kernels (Zero External Dependencies)

```bash
# TypeScript kernel (Node.js 22.6+ — 9 verification suites)
node --test reference/ts/resolver.test.ts reference/ts/hardening.test.ts

# Python kernel (Python 3.10+ — full parity suite)
PYTHONPATH=reference/python python3 -m unittest discover -s reference/python -v
```

## License

[MIT](LICENSE)
