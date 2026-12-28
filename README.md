# Intent Contract Model (`ICM`)

> A first-principles architectural design pattern for large-scale, multi-brand, and agentic test automation.

`ICM` replaces the UI-geography coupling of the **Page Object Model (`POM`)** with four strictly decoupled primitives:

- **I — Intent Contracts:** Typed, transport-agnostic domain state transition schemas (`SETUP` vs. `TARGET` posture).
- **C — Context Trait Bindings:** $N$-dimensional specificity adapters (`Brand × Locale × Viewport × Flag × Transport`) replacing OOP inheritance trees.
- **R — Tiered JIT Runtime:** Deterministic compiled CI fast-path (`0` LLM tokens) paired with guardrailed agentic drift resolution and git patch emission.
- **O — Causal Oracles:** Multi-signal domain verifiers uniting DOM state, causal network/protocol mutations, and runtime fault telemetry.

*Specification and reference contracts are maintained in `docs/` and `reference/`.*
