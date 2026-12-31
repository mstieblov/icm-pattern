# 02 — Core Specification: Intent Contract Model (`ICM`)

## 1. Architectural Thesis

The **Intent Contract Model (`ICM`)** replaces `POM` by inverting its two foundational choices:

| Dimension | Page Object Model (`POM`) | Intent Contract Model (`ICM`) |
| :--- | :--- | :--- |
| **Primary Axis** | **Page** — UI geography & URL boundaries | **Intent** — Domain capability & state transition |
| **Methodology** | **Object** — Stateful OOP class hierarchies | **Contract** — Typed schemas, context bindings, & causal invariants |
| **Setup vs. Target** | Locked to UI driver (`page`) for all steps | `SETUP` elevates `seed/api` + `syncBarrier`; `TARGET` locks `ui` |
| **Context Variance** | `BasePage` subclassing or `if/else` flags | CSS-like Context Specificity (`platform`, `viewport`, `tier`, `flag`, `locale`, `brand`) |
| **AI / Agent Role** | Unbounded runtime healing or brittle codegen | Guardrailed Tier-2 drift recovery $\rightarrow$ Tier-3 declarative `.icm.patch` |
| **Verification** | Ad-hoc DOM `expect()` assertions | Multi-signal **Causal Oracles** (Surface + Protocol + Telemetry) |

---

## 2. The Four Decoupled Primitives (`I · C · R · O`)

```mermaid
flowchart LR
    T["Test Scenario"] -->|"setup() / target()"| I["I · Intent Contract"]
    I -->|"Resolved by Runtime Coordinates"| C["C · Context Trait Binding"]
    C -->|"UI Transport"| F["Stateless UI Facets + Ambient Guards"]
    C -->|"API / Seed Transport"| A["Fast Protocol Hydration"]
    F --> R["R · Tiered JIT Runtime"]
    A --> R
    R -->|"Causal Envelope"| O["O · Multi-Signal Oracle"]
```

### `I` — Intent Contract (`intents/`)
A pure, zero-driver declarative schema defining a domain state transition:
* **Typed `Input` and `Output` schemas** (doubling directly as machine-plannable AI/MCP tool definitions).
* **Explicit state tags:** `preconditions` required before execution and `postconditions` guaranteed on success.
* **Causal protocol expectations:** optional declaration of underlying network mutations expected when executed over UI.

### `C` — Context Trait Bindings (`bindings/`)
Concrete implementations registered against a **Trait Coordinate Predicate** (`{ brand, locale, viewport, tier, flag }`) and a **Transport** (`ui | api | seed`):
* **UI Bindings** never hold monolithic page state; they compose small, stateless **Facets** (`bindings/facets/`) built from **Semantic Slots**.
* **Ambient Bindings** (`bindings/ambient/`) handle asynchronous, non-causal UI interrupts (GDPR banners, geo-gates, promo drawers) scoped to matching brand/locale coordinates.

### `R` — Tiered JIT Runtime (`runtime/`)
Executes bindings according to the step's **Execution Posture**:
* **`flow.setup(Intent, input)` — Elastic Posture:** Prefers fastest registered transport (`seed > api > ui`). Permits elastic agentic recovery if UI fallback encounters drift.
* **`flow.target(Intent, input)` — Strict Posture:** Locks transport (typically `ui`), opens a **Causal Envelope** recording network/console/trace activity, and enforces **Anti-Bug-Masking Guardrails** (forbidding alternate routes or bypassing missing/disabled controls).

### `O` — Causal Domain Oracles (`oracles/`)
Standalone, reusable verifiers that assert postconditions across three synchronized planes:
1. **Surface Plane:** User-observable UI state and accessibility semantics.
2. **Protocol Plane:** Causal HTTP/GraphQL request/response status and payload invariants captured inside the Intent's execution envelope.
3. **Telemetry Plane:** Absence of uncaught page errors, console faults, or invariant violations during the transition.

---

## 3. Strict Dependency Direction

Dependencies point strictly inward toward **Intent Contracts**:

```text
Tests ──► Intents + Oracles
Bindings ──► Intents + Stateless Facets
Runtime ──► Intents + Bindings + Oracles
Intents ──► (Zero dependencies on Playwright, UI selectors, or Brand logic)
```

Test files never import `Facet` files or brand-specific bindings directly. Adding a 16th brand requires **zero edits** to existing test specs or Intent contracts—only registering the new brand's divergent trait bindings.

---

## 4. Architectural Alternatives Considered

1. **Pure State-Graph Model (`SGM`):** Modeling the entire application as a finite-state graph where tests are dynamically computed graph traversals. *Rejected as the sole core requirement* because deterministic data-heavy regression debugging suffers under state-space explosion; however, `ICM` preserves optional `pre/post` state tags on Intents so graph planners and AI explorers can still traverse `ICM` registries when desired.
2. **UI-Only Semantic Facet Model (`SFM`):** Breaking Pages into brand-themed micro-components without Intent contracts or multi-transport switching. *Rejected* because it leaves precondition `SETUP` locked to slow UI execution and omits protocol-level Causal Oracles.
