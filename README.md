# Intent Contract Model (`ICM`)

> **From UI Geography (`POM`) to Domain State Contracts (`ICM`).**
> A first-principles architectural design pattern for large-scale, multi-brand, and agentic test automation.

---

## Why `ICM` Exists

The **Page Object Model (`POM`)** couples four completely different rates of change inside monolithic page classes: DOM selectors, widget mechanics, multi-brand flow topology, and business invariants. At enterprise scale—and when introducing AI agents—`POM` breaks down across five structural fronts:

1. **1D OOP inheritance collapses** across $N$-dimensional product matrices (`Brand × Locale × Viewport × Tier × FeatureFlag`).
2. **Transport lock-in** traps precondition setup inside slow UI steps instead of seamlessly hydrating state via API/seed shortcuts.
3. **Reactive & causal blindness** produces opaque `30s locator timeout` symptoms instead of linking UI transitions to causal `4xx/5xx` protocol mutations and runtime console faults.
4. **The Agentic Bug-Masking Paradox:** unconstrained AI self-healing can route around broken or disabled primary CTAs, turning P0 outages into green builds.
5. **The Probabilistic CI Tax:** invoking LLMs on routine CI runs destroys speed, cost, and determinism.

---

## Architecture Overview (`I · C · R · O`)

```mermaid
flowchart LR
    Spec["Test Scenario (Zero Selectors / Zero Brand Branches)"]
    Spec -->|"icm.setup() [Elastic]"| I["I · Intent Contract"]
    Spec -->|"icm.target() [Strict]"| I
    I -->|"N-D Specificity Match"| C["C · Context Trait Binding"]
    C -->|"SETUP: seed > api > ui"| Fast["API / Storage Hydration"]
    C -->|"TARGET: locked UI"| UI["Stateless UI Facets + Ambient Guards"]
    Fast --> R["R · Tiered JIT Runtime"]
    UI --> R
    R -->|"Tier 1: 0-Token Native Speed"| Env["Causal Envelope"]
    R -.->|"Tier 2 Drift -> Tier 3 .icm.patch"| Env
    Env -->|"DOM + Protocol + Telemetry"| O["O · Multi-Signal Domain Oracle"]
```

| Dimension | Page Object Model (`POM`) | Intent Contract Model (`ICM`) |
| :--- | :--- | :--- |
| **Primary Abstraction** | **Page** (screen / URL boundary) | **Intent** (typed domain state transition) |
| **Multi-Brand Scaling** | Subclass trees or `if (brand)` branches | CSS-like $N$-dimensional **Trait Specificity** |
| **Setup vs. Target** | UI-locked (`LoginPage`, `CartPage`) | `SETUP` elevates `seed/api`; `TARGET` locks `ui` |
| **UI Decomposition** | Stateful Page / Component classes | Stateless **Facets** + **Semantic Slots** + **Ambient Guards** |
| **Agentic Execution** | Unbounded runtime healing | **Tier 1** (`0` LLM) $\rightarrow$ **Tier 2** Guardrailed ARIA $\rightarrow$ **Tier 3** Git Patch |
| **Verification** | Ad-hoc DOM assertions | **Causal Oracles** (DOM + HTTP/GraphQL + Console/Trace) |

---

## Specification & ADR Index

* **Core Specifications**
  * [01 — Why the Page Object Model (`POM`) Breaks at Scale](docs/01-why-pom-breaks.md)
  * [02 — Core Specification: Intent Contract Model (`ICM`)](docs/02-icm-core-architecture.md)
  * [03 — Playwright UI Integration Blueprint](docs/03-playwright-integration.md)
* **Architecture Decision Records (ADRs)**
  * [ADR-0001 — CSS-Like $N$-Dimensional Trait Specificity Over OOP Inheritance](docs/adr/0001-trait-specificity-over-inheritance.md)
  * [ADR-0002 — Tiered JIT Execution and Anti-Bug-Masking Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md)
  * [ADR-0003 — Causal Envelopes and Multi-Signal Domain Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md)
* **Reference TypeScript Contracts & Engine (`reference/ts/`)**
  * [`contracts.ts`](reference/ts/contracts.ts) — Framework-agnostic `IntentContract`, `IntentBinding`, `TransitionEvidence`, and `DomainOracle` types.
  * [`playwright-facet.ts`](reference/ts/playwright-facet.ts) — Stateless Playwright `defineFacet`, `slot`, and `Tier2SlotResolver` anti-masking contracts.
  * [`resolver.ts`](reference/ts/resolver.ts) — Deterministic $N$-dimensional trait specificity & posture resolution engine.
  * [`resolver.test.ts`](reference/ts/resolver.test.ts) — Unit verification suite for multi-brand specificity, transport elevation, tie-breaking, and capability discovery.

---

## Target Project Layout (Playwright Reference)

```text
src/
├── intents/       # Pure typed transition contracts (zero Playwright/DOM imports)
├── bindings/
│   ├── facets/    # Stateless UI micro-units with Tier-1 Locators + Slot Contracts
│   ├── api/       # Fast protocol shortcuts automatically preferred during icm.setup()
│   ├── ambient/   # Brand/locale page.addLocatorHandler() interrupt guards
│   └── matrix/    # N-D Trait registrations ([brand, locale, viewport, flags])
├── oracles/       # Reusable 3-plane verifiers (Surface + Causal HTTP + Telemetry)
└── runtime/       # Playwright icm fixture, Causal Envelope, and Tier 1-3 JIT engine
```

## Verifying Reference Contracts

Requires Node.js 22.6+ (native TypeScript execution, zero `npm install` dependencies):

```bash
node --test reference/ts/resolver.test.ts
```

## License

[MIT](LICENSE)
