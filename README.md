# Intent Contract Model (`ICM`)

An architecture pattern for test automation built for multi-brand matrices, Web + Native Mobile suites, and AI-assisted maintenance—without the class-hierarchy mess of the Page Object Model (`POM`).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/icm-sketch-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/icm-sketch-light.svg" />
    <img src="assets/icm-sketch-light.svg" alt="Intent Contract Model (ICM) Architecture Sketch" width="100%" />
  </picture>
</p>

## What a Test Actually Looks Like

Tests never import Page classes, selectors, or `if (brand === 'B')` checks. They describe **domain transitions** (`setup` vs. `target`) and verify outcomes through **Oracles**:

```ts
test('customer can place an order', async ({ icm }) => {
  // Elastic precondition: uses API / seed + deep-link sync if registered, UI fallback otherwise
  const cart = await icm.setup(PopulateCart, { sku: 'SHOE-42', qty: 1 });

  // Strict target under test: locks UI transport, opens causal network/error capture, blocks AI bug-masking
  const order = await icm.target(SubmitOrder, { cartId: cart.id, payment: 'DEFAULT' });

  // Checks screen state + causal REST/GraphQL response + zero uncaught runtime errors together
  await icm.verify(OrderConfirmedOracle, order);
});
```

That exact same test runs unchanged across `Brand A` (1-page web checkout), `Brand B · Germany` (3-step wizard + mandatory SEPA consent), and native `iOS` / `Android` builds.

## Why Move Past `POM`?

`POM` organizes code around **screens and URLs**. In real multi-brand or cross-platform products, four things change at completely different speeds—selectors, widget types, step order, and business rules—yet `POM` glues all four inside `CheckoutPage`.

- **No inheritance trees for multi-brand:** Instead of `BrandBGermanyCheckoutPage extends BaseCheckoutPage`, bindings match runtime coordinates (`brand`, `platform`, `locale`, `tier`, `viewport`, `flags`) by CSS-like specificity, with named mid-flow checkpoints for regional steps.
- **Fast preconditions without split-brain bugs:** `icm.setup()` automatically prefers `seed` or `api` adapters paired with a client `syncBarrier` (storage hydration or deep-link), plus automatic reverse-order (`LIFO`) teardown cleanup across parallel CI workers.
- **AI drift recovery that cannot hide P0 bugs:** Steady-state CI runs at native driver speed with `0` LLM tokens. If a refactor renames a locator, Tier 2 inspects a compact accessibility/`FlatUiNode` digest—refusing to route around missing or disabled `TARGET` buttons—and stages a declarative JSON `.icm.patch` that is saved **only if** the Oracle passes.
- **Real root causes instead of 30s DOM timeouts:** Causal Oracles link UI actions to outbound REST/GraphQL mutations (including `HTTP 200` responses carrying GraphQL `errors[]`) and console faults—even in 100% black-box UI mode.

## Ecosystem Fit

| Stack | Role | `SETUP` Fast Path | 3-Plane Causal Oracles | Drift Digest |
| :--- | :--- | :--- | :--- | :--- |
| **Playwright** | Web Driver & TS Runner | `APIRequestContext` + `storageState` | Native (`response` + `pageerror` + DOM) | `ariaSnapshot()` YAML (~2 KB) |
| **Oxium** | Mobile Engine (Rust · Py/TS/Kt) | `open_deep_link` + embedded `NetMock` | Native (`FlatUiNode` + `NetMock` + Perfetto/HAR) | `<5 ms` `FlatUiNode` semantic digest |
| **`pytest`** | Polyglot Web + Mobile Runner | `httpx` + driver `syncBarrier` | Delegates to Oxium / Playwright / BiDi | Python MCP / schema adapter |
| **Selenium 4** | Web Driver (BiDi / Classic) | Host HTTP + cookies | Full on WebDriver BiDi; DOM-only on W3C | JS ARIA/DOM projection |
| **Appium** | Mobile Driver (W3C HTTP) | Host HTTP + `mobile: deepLink` *(saves 15–30s/test)* | Surface + Logcat/Syslog (HTTP needs MITM) | Pruned `page_source` XML |
| **Robot Framework** | Keyword ATDD Runner | `Setup Intent` dynamic keyword | `Verify Oracle` dynamic keyword | Handled inside `IcmRobotLibrary` |

## Docs, Research & ADRs

- **Design Specs**
  - [01 — Why `POM` Breaks at Scale](docs/01-why-pom-breaks.md)
  - [02 — Core `ICM` Architecture](docs/02-icm-core-architecture.md)
  - [03 — Playwright UI Blueprint](docs/03-playwright-integration.md)
- **Research (`research/`)**
  - [01 — Formal State Model, Complexity Bounds & Split-Brain Proofs](research/01-formal-model-and-complexity.md)
  - [02 — 100% UI-Only Mode vs. Multi-Transport Winnings](research/02-ui-only-vs-multi-transport-analysis.md)
  - [03 — Mobile Physics: Oxium vs. Appium](research/03-mobile-architecture-oxium-and-appium.md)
  - [04 — Cross-Framework Matrix: Playwright, Selenium, `pytest`, Robot](research/04-cross-framework-ecosystem-matrix.md)
- **Architecture Decision Records (`docs/adr/`)**
  - [ADR-0001 — Trait Specificity Over Inheritance](docs/adr/0001-trait-specificity-over-inheritance.md)
  - [ADR-0002 — Tiered JIT & Anti-Bug-Masking Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md)
  - [ADR-0003 — Causal Envelopes & Multi-Signal Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md)
  - [ADR-0004 — Trait Interceptors, Sync Barriers & Mobile Virtualization](docs/adr/0004-architectural-hardening-composition-sync-and-virtualization.md)
  - [ADR-0005 — Negative Outcomes, State Ledger & LIFO Saga Rollback](docs/adr/0005-outcomes-state-ledger-and-saga-compensation.md)
  - [ADR-0006 — Patch AST Security, Deduplication & Heal-Verify-Lock](docs/adr/0006-patch-ast-security-and-heal-verify-lock.md)
  - [ADR-0007 — GraphQL Classifiers, Mid-Flow Checkpoints & Matrix Doctor](docs/adr/0007-protocol-classifiers-checkpoints-and-matrix-doctor.md)
- **Reference Kernels (`reference/`, zero external dependencies)**
  - TypeScript: [`contracts.ts`](reference/ts/contracts.ts) · [`resolver.ts`](reference/ts/resolver.ts) · [`runtime.ts`](reference/ts/runtime.ts) · [`doctor.ts`](reference/ts/doctor.ts) · [`playwright-facet.ts`](reference/ts/playwright-facet.ts)
  - Python: [`icm_core.py`](reference/python/icm_core.py) · [`test_icm_core.py`](reference/python/test_icm_core.py)

## Run Reference Tests

```sh
node --test reference/ts/resolver.test.ts reference/ts/hardening.test.ts
PYTHONPATH=reference/python python3 -m unittest discover -s reference/python -v
```

## License

[MIT](LICENSE)
