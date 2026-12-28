# Intent Contract Model (`ICM`)

[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25730735-blue)](https://doi.org/10.5281/zenodo.25730735)

An architecture pattern for large-scale and AI-assisted test automation.

The **Page Object Model (`POM`)** is a great pattern and still the right choice for many projects—it is simple, familiar, and works well when tests map cleanly onto screens. **`ICM` is intentionally more structured and carries more upfront complexity.** It is built for a different scope: large suites with heavy setup overhead, evolving UIs across platforms or feature flags, and teams introducing AI agents without risking silent test regressions.

Use the simplest pattern that fits your suite.

<p align="center">
  <img src="assets/icm-architecture.jpg" alt="Intent Contract Model (ICM) Architecture Diagram" width="100%" />
</p>

## OOP Model: `ICM` vs. `POM`

Both `POM` and `ICM` are **object-oriented**. The difference is *how* they apply OOP: `POM` leans on **class inheritance** around screens (`CheckoutPage extends BasePage`), while `ICM` leans on **composition, interfaces, and strategy objects** around domain actions.

| OOP Principle | How `POM` Usually Applies It | How `ICM` Applies It |
| :--- | :--- | :--- |
| **Encapsulation** | Bundles selectors + flows + waits for an entire screen in one `Page` class | Keeps selectors inside small, stateless **`Facet`** objects; keeps domain rules inside **`Intent`** contracts |
| **Inheritance vs. Composition** | Often evolves into `BasePage -> CheckoutPage -> MobileCheckoutPage -> VariantCheckoutPage` | Zero inheritance trees — **`Binding`** strategies compose small **`Facet`** objects |
| **Polymorphism** | Overriding methods in subclasses or branching with `if/else` | Multiple **`Binding`** strategy objects implement the same **`Intent`** interface (`api` vs. `ui`, `web` vs. `android` vs. `ios`) |
| **Single Responsibility** | A `Page` class changes when selectors, layout, flows, or assertions change | Each piece has one reason to change: `Intent` (contract), `Facet` (UI controls), `Binding` (how to run), `Oracle` (how to verify) |
| **Open-Closed Principle** | Adding a new variant or experiment often means editing existing `Page` classes | Add a new `Binding` or checkpoint interceptor without editing existing tests or flows |

**No external package required:** `reference/` holds small zero-dependency kernels purely so the `examples/` folders don't duplicate boilerplate inside this repo. In your own project, you own those base interfaces directly inside your `adapter/` or `runtime/` layer—test authors only import `Intent`s, `Oracle`s, and the `icm` fixture.

## What a Test Looks Like

Tests focus on **what the user does** and **what must be true**, without referencing selectors or page classes:

```ts
test('customer can complete checkout', async ({ icm }) => {
  // Precondition setup: fast API/seed adapter + syncBarrier when available, UI fallback otherwise
  await icm.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await icm.setup(AddToCart, { sku: 'PRO-42', qty: 1 });

  // Target under test: locked to UI, captures causal network/error signals, strict AI guardrails
  const order = await icm.target(SubmitOrder, { cartId: cart.cartId, cardToken });

  // Verifies UI state, causal REST/GraphQL response, and runtime errors together
  await icm.verify(OrderConfirmedOracle, order);
});
```

## Core Ideas

- **Intents over Screens (`I`):** Actions are modeled as typed state transitions (`In -> Out`, with optional `ok | rejected` outcomes and active precondition checks) rather than page classes.
- **Context-Resolved Adapters (`C`):** Implementation bindings match active runtime context (`platform`, `viewport`, `tier`, `flags`, `locale`, `brand`) by specificity—and stay empty (`{}`) on single-product suites.
- **Setup vs. Target Posture (`R`):** `setup()` can use fast API/seed paths with a client `syncBarrier` and automatic reverse-order (`LIFO`) cleanup. `target()` runs through the real UI at native driver speed (`0` LLM tokens in CI). If a locator drifts, Tier-2 resolution uses compact accessibility/`FlatUiNode` snapshots, refuses to bypass missing or disabled controls, and saves a declarative JSON `.icm.patch` only after the Oracle passes.
- **3-Plane Oracles (`O`):** Postconditions verify rendered UI, causal REST/GraphQL mutations (including `HTTP 200` GraphQL errors), and console faults together—even in black-box UI-only mode.

For the full trade-off analysis, complexity math, and edge-case hardening, see [`research/`](research/) and [`docs/adr/`](docs/adr/).

## Stack Compatibility

`ICM` runs cleanly alongside whatever runner and driver fits your stack:

| Stack | Role | Details |
| :--- | :--- | :--- |
| **Playwright** | Web driver & TS runner | [Playwright Blueprint](docs/03-playwright-integration.md) · [Domain-Sliced Example](examples/playwright/README.md) |
| **Oxium** | Native mobile engine (Rust) | [Mobile Research](research/03-mobile-architecture-oxium-and-appium.md) · [Example](examples/oxium/README.md) |
| **`pytest`** | Python runner (Web + Mobile) | [Omnichannel Example](examples/pytest/README.md) |
| **Selenium 4** | Web driver (BiDi / Classic) | [Selenium 4 Example](examples/selenium/README.md) · [Ecosystem Matrix](research/04-cross-framework-ecosystem-matrix.md) |
| **Robot Framework** | Keyword ATDD runner | [Robot Example](examples/robot/README.md) · [Ecosystem Matrix](research/04-cross-framework-ecosystem-matrix.md) |

## Repository Guide

- **Specs (`docs/`):** [01 — Where `POM` Hits Its Ceiling](docs/01-why-pom-breaks.md) · [02 — Core `ICM` Architecture](docs/02-icm-core-architecture.md) · [03 — Playwright Integration](docs/03-playwright-integration.md) · [04 — Building Different Types of Tests](docs/04-testing-types-guide.md)
- **Research (`research/`):** [01 — Formal Model & Complexity](research/01-formal-model-and-complexity.md) · [02 — UI-Only vs. Multi-Transport](research/02-ui-only-vs-multi-transport-analysis.md) · [03 — Oxium & Appium](research/03-mobile-architecture-oxium-and-appium.md) · [04 — Ecosystem Matrix](research/04-cross-framework-ecosystem-matrix.md)
- **ADRs (`docs/adr/`):** [0001 Trait Specificity](docs/adr/0001-trait-specificity-over-inheritance.md) · [0002 Tiered JIT & Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md) · [0003 Causal Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md) · [0004 Sync & Virtualization](docs/adr/0004-architectural-hardening-composition-sync-and-virtualization.md) · [0005 Outcomes & Saga Rollback](docs/adr/0005-outcomes-state-ledger-and-saga-compensation.md) · [0006 Patch AST Security](docs/adr/0006-patch-ast-security-and-heal-verify-lock.md) · [0007 Protocol Classifiers & Doctor](docs/adr/0007-protocol-classifiers-checkpoints-and-matrix-doctor.md)
- **Examples (`examples/`):** [`playwright/`](examples/playwright/README.md) · [`pytest/`](examples/pytest/README.md) · [`oxium/`](examples/oxium/README.md) · [`selenium/`](examples/selenium/README.md) · [`robot/`](examples/robot/README.md)
- **Zero-Dependency Reference Kernels (`reference/`):** [TypeScript](reference/ts/) · [Python](reference/python/)

## License

[MIT](LICENSE) — Mykhailo Stieblov (`mstieblov`)
