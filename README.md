# Intent Contract Model (`ICM`)

A test automation design pattern built from scratch to solve the structural ceilings of the **Page Object Model (`POM`)** in large suites and AI-driven workflows.

`POM` works fine when a suite is small and every test just clicks elements on static screens. At scale—and especially once AI agents enter authoring, execution, and maintenance—modeling tests around **Pages** breaks down: Page classes turn into stateful God objects, preconditions stay trapped in slow UI clicks, failures surface as blind `30s locator timeouts`, and naive AI "self-healing" can route around broken primary buttons and hide real P0 bugs.

`ICM` replaces screen-centric Page classes with **typed domain transitions (`Intents`)**, **context-resolved adapters (`Facets` & fast `Setup` shortcuts)**, **guarded tiered execution**, and **multi-signal `Oracles`**.

<p align="center">
  <img src="assets/icm-architecture.jpg" alt="Intent Contract Model (ICM) Hand-Drawn Architecture Diagram" width="100%" />
</p>

## What a Test Looks Like

Tests never import Page classes or locators. Each step declares whether it is **precondition setup** (`icm.setup`) or the **actual behavior under verification** (`icm.target`), followed by an **Oracle**:

```ts
test('customer can complete checkout', async ({ icm }) => {
  // SETUP (elastic): uses fast API/seed + client syncBarrier if registered, UI fallback otherwise
  await icm.setup(Authenticate, { user: 'qa@example.com' });
  const cart = await icm.setup(PopulateCart, { sku: 'PRO-42', qty: 1 });

  // TARGET (strict): locks UI transport, records causal network/console traffic, blocks AI bug-masking
  const order = await icm.target(SubmitOrder, { cartId: cart.id, payment: 'CARD' });

  // ORACLE: asserts UI state + causal REST/GraphQL mutation + zero uncaught runtime errors together
  await icm.verify(OrderConfirmedOracle, order);
});
```

## Which `POM` Gaps `ICM` Closes

| `POM` Limitation at Scale | How `ICM` Solves It |
| :--- | :--- |
| **Screen geography & God Page classes**<br>Modern SPAs, drawers, modals, and cross-screen flows don't fit 1-class-per-URL; core pages bloat to 1,000+ lines with hidden ordering assumptions. | **Typed `Intent` Contracts + `StateLedger`**<br>Tests compose domain transitions (`In -> Out`) with enforced preconditions, `Ok \| Rejected` negative outcomes, and small stateless UI **Facets**. |
| **Setup vs. Target UI lock-in**<br>In a 7-step test, 6 steps are setup. Driving all 6 through Page Objects multiplies runtime and UI flakiness—or creates duplicate API helpers that drift. | **Dual Execution Posture (`setup` vs. `target`)**<br>`setup()` automatically elevates `seed` / `api` adapters with a client `syncBarrier` and reverse-order (`LIFO`) teardown cleanup; `target()` locks onto the real UI. |
| **Blind `30s locator timeout` failures**<br>Page methods only watch DOM selectors, hiding backend `422/500` responses, GraphQL `200` payloads containing `errors[]`, or uncaught JS crashes. | **3-Plane Causal Oracles**<br>Every `target()` opens a Causal Envelope capturing UI state, outbound REST/GraphQL mutations, and runtime console faults—even in 100% black-box UI mode. |
| **Hostile to AI agents & P0 bug-masking**<br>Agents drown in imperative Page hierarchies, live CI LLM calls cost a fortune, and unconstrained self-healing routes around broken CTAs to turn outages green. | **Tiered JIT Runtime + Anti-Masking Guardrails**<br>**Tier 1** runs at native driver speed (`0` LLM tokens in CI). On locator drift, **Tier 2** checks ARIA / `FlatUiNode` digests, refuses to bypass missing/disabled `TARGET` controls, and stages a safe JSON AST `.icm.patch` locked **only if** the Oracle passes. |
| **Fragile `BasePage` inheritance on variants**<br>Subclassing or `if/else` branching inside Page classes breaks down across mobile vs. desktop viewports, feature flags, roles, platforms, or white-label variants. | **CSS-Like Context Specificity**<br>Bindings match runtime coordinates (`platform`, `viewport`, `tier`, `flags`, `locale`, `brand`) by specificity weight, with named mid-flow checkpoints and ambient popup guards. |

## Cross-Stack Fit

`ICM` separates the orchestration runner from the underlying Web or Mobile driver:

| Stack | Role | `SETUP` Fast Path | 3-Plane Causal Oracles | Drift Digest |
| :--- | :--- | :--- | :--- | :--- |
| **Playwright** | Web Driver & TS Runner | `APIRequestContext` + `storageState` | Native (`response` + `pageerror` + DOM) | `ariaSnapshot()` YAML (~2 KB) |
| **Oxium** | Mobile Engine (Rust · Py/TS/Kt) | `open_deep_link` + embedded `NetMock` | Native (`FlatUiNode` + `NetMock` + Perfetto/HAR) | `<5 ms` `FlatUiNode` semantic digest |
| **`pytest`** | Polyglot Web + Mobile Runner | `httpx` + driver `syncBarrier` | Delegates to Oxium / Playwright / BiDi | Python MCP / schema adapter |
| **Selenium 4** | Web Driver (BiDi / Classic) | Host HTTP + cookies | Full on WebDriver BiDi; DOM-only on W3C | JS ARIA/DOM projection |
| **Appium** | Mobile Driver (W3C HTTP) | Host HTTP + `mobile: deepLink` *(saves 15–30s/test)* | Surface + Logcat/Syslog (HTTP needs MITM) | Pruned `page_source` XML |
| **Robot Framework** | Keyword ATDD Runner | `Setup Intent` dynamic keyword | `Verify Oracle` dynamic keyword | Handled inside `IcmRobotLibrary` |

## Docs, Research & Reference Code

- **Specifications (`docs/`)**
  - [01 — Why `POM` Breaks at Scale](docs/01-why-pom-breaks.md)
  - [02 — Core `ICM` Architecture](docs/02-icm-core-architecture.md)
  - [03 — Playwright UI Blueprint](docs/03-playwright-integration.md)
- **Examples (`examples/`)**
  - [Playwright — Domain-Sliced Production Layout (`examples/playwright/`)](examples/playwright/README.md)
  - [`pytest` — Omnichannel Mobile + Web Layout (`examples/pytest/`)](examples/pytest/README.md)
- **Scientific Research (`research/`)**
  - [01 — Formal State Model, Complexity Bounds & Split-Brain Proofs](research/01-formal-model-and-complexity.md)
  - [02 — 100% UI-Only Mode vs. Multi-Transport Winnings](research/02-ui-only-vs-multi-transport-analysis.md)
  - [03 — Mobile Physics: Oxium vs. Appium](research/03-mobile-architecture-oxium-and-appium.md)
  - [04 — Cross-Framework Matrix: Playwright, Selenium, `pytest`, Robot](research/04-cross-framework-ecosystem-matrix.md)
- **Architecture Decision Records (`docs/adr/`)**
  - [ADR-0001 — Context Trait Specificity Over OOP Inheritance](docs/adr/0001-trait-specificity-over-inheritance.md)
  - [ADR-0002 — Tiered JIT Execution & Anti-Bug-Masking Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md)
  - [ADR-0003 — Causal Envelopes & Multi-Signal Domain Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md)
  - [ADR-0004 — Interceptors, Sync Barriers & Mobile Virtualization](docs/adr/0004-architectural-hardening-composition-sync-and-virtualization.md)
  - [ADR-0005 — Negative Outcomes, State Ledger & LIFO Saga Rollback](docs/adr/0005-outcomes-state-ledger-and-saga-compensation.md)
  - [ADR-0006 — Patch AST Security, Deduplication & Heal-Verify-Lock](docs/adr/0006-patch-ast-security-and-heal-verify-lock.md)
  - [ADR-0007 — GraphQL Classifiers, Mid-Flow Checkpoints & Matrix Doctor](docs/adr/0007-protocol-classifiers-checkpoints-and-matrix-doctor.md)
- **Zero-Dependency Reference Kernels (`reference/`)**
  - TypeScript: [`contracts.ts`](reference/ts/contracts.ts) · [`resolver.ts`](reference/ts/resolver.ts) · [`runtime.ts`](reference/ts/runtime.ts) · [`doctor.ts`](reference/ts/doctor.ts) · [`playwright-facet.ts`](reference/ts/playwright-facet.ts)
  - Python: [`icm_core.py`](reference/python/icm_core.py) · [`test_icm_core.py`](reference/python/test_icm_core.py)

## Run Reference Tests

```sh
node --test reference/ts/resolver.test.ts reference/ts/hardening.test.ts
node examples/playwright/src/runtime/icm-mcp.server.ts
PYTHONPATH=reference/python python3 -m unittest discover -s reference/python -v
python3 -m unittest discover -s examples/pytest/tests -v
```

## License

[MIT](LICENSE)
