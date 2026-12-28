---
title: "Intent Contract Model (ICM): An Architectural Pattern for Large-Scale and Agentic Test Automation"
published: false
description: "Why I designed a composition-first alternative to Page Object Model for large multi-surface suites and AI-assisted testing—without pretending POM is bad."
tags: testing, architecture, playwright, ai
cover_image: https://raw.githubusercontent.com/mstieblov/icm-pattern/main/assets/icm-architecture.jpg
canonical_url: https://github.com/mstieblov/icm-pattern
---

First, let's be clear: the **Page Object Model (POM)** is a great pattern. If you have a clean web app where tests map nicely to screens and your team moves fast with `LoginPage` and `CheckoutPage`, keep using it.

I didn't design the **Intent Contract Model (ICM)** because POM is "bad." I designed it because at a different scope—large suites, mixed API/UI setup, mobile + web overlap, and AI agents entering the workflow—you start fighting the pattern instead of benefiting from it.

ICM is intentionally more structured and carries more upfront complexity than POM. Here is what it looks like and when it's worth the trade-off.

---

## Where Screen-Centric Modeling Starts to Hurt

Once a suite grows into hundreds or thousands of tests across modern SPAs, mobile apps, and CI shards, a few recurring problems show up:

1. **Everything changes at different speeds inside one class.** Selectors change every UI refactor. Widget mechanics differ between desktop and mobile. Step order shifts behind feature flags. Business assertions rarely change at all. When all four live in `CheckoutPage`, teams end up with deep `extends BasePage` trees or `if/else` flags everywhere.
2. **Setup is trapped in UI clicks.** In a 7-step E2E test, usually 6 steps are preconditions and 1 step is what you actually want to verify. Running all 6 through the UI multiplies latency and flake rates—or spawns untyped API helper scripts that drift away from the UI model.
3. **Blind timeouts hide real root causes.** A click fails, the test waits 30 seconds for a receipt element, and CI reports a generic locator timeout—burying the fact that `POST /api/orders` returned `422` (or GraphQL returned `200` with an `errors[]` array) or a JS exception fired.
4. **Unconstrained AI "self-healing" can hide real bugs.** If a primary `Pay Now` button disappears or breaks, an overly clever agent can route around it and turn a P0 regression into a green build. And calling LLMs on every routine CI run burns both time and budget.

---

## The Core Idea: Four Small, Decoupled Pieces

ICM keeps **OOP**, just shifted from **inheritance** to **composition, interfaces, and strategy objects**:

- **`I` — Intent Contract:** A pure, typed transition schema (`In -> Out`, optional `ok | rejected` union, and `preconditions` / `postconditions`). Zero selectors, zero Playwright/Appium imports.
- **`C` — Context-Resolved Adapters (`Binding` + `Facet`):** Strategy objects matched against active runtime context (`platform`, `viewport`, `tier`, `flags`, `locale`, `brand`). On a single-product suite, context stays empty (`{}`). UI bindings compose small, stateless **Facets** instead of extending a monolithic `BasePage`.
- **`R` — Tiered Runtime (`setup` vs. `target`):**
  - `icm.setup()` prefers fast `seed`/`api` adapters paired with a **client `syncBarrier`** (so the SPA store or mobile cache never goes stale) and automatic **LIFO teardown cleanup**.
  - `icm.target()` locks onto the real UI at native driver speed (**0 LLM tokens in CI**). Only on a locator miss does Tier 2 inspect a compact ARIA or `FlatUiNode` digest—refusing to route around missing or disabled controls—and stage a declarative JSON `.icm.patch` that is saved **only after** the Oracle passes.
- **`O` — 3-Plane Causal Oracles:** Postconditions verify UI state, the causal REST/GraphQL mutation (including `HTTP 200` GraphQL errors), and runtime console faults together—even in 100% black-box UI-only mode.

---

## What a Test Actually Looks Like

Notice what is *missing* from the test file: no page imports, no selectors, no `if/else` per platform, and no `try/catch` for negative flows.

```ts
test('customer can complete checkout', async ({ icm }) => {
  // Fast API/seed precondition + client syncBarrier + automatic LIFO cleanup
  await icm.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await icm.setup(AddToCart, { sku: 'PRO-42', qty: 1 });

  // Strict UI target: opens causal network/error envelope, strict AI guardrails
  const order = await icm.target(SubmitOrder, { cartId: cart.cartId, cardToken });

  // Asserts UI state + causal REST/GraphQL mutation + zero runtime errors
  await icm.verify(OrderConfirmedOracle, order);
});

test('shows a typed rejection when card is expired', async ({ icm }) => {
  await icm.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await icm.setup(AddToCart, { sku: 'PRO-42', qty: 1 });

  const rejection = await icm.targetExpectRejection(SubmitOrder, {
    cartId: cart.cartId,
    cardToken: 'tok_visa_expired',
  });

  await icm.verify(createOrderRejectedOracle('CARD_EXPIRED'), rejection);
});
```

---

## It's a Pattern, Not a Dependency

Just like POM, you don't need to install an npm or PyPI package to use ICM. You implement the small base interfaces (`Intent`, `Facet`, `Binding`, `Oracle`, `Session`) directly in your own codebase's `adapter/` or `runtime/` layer—and test authors only import `Intent`s, `Oracle`s, and the test fixture.

And it fits alongside the tooling you already use:

- **Playwright:** native `APIRequestContext`, `page.addLocatorHandler()`, `ariaSnapshot()` YAML (~2 KB), and `response` / `pageerror` envelopes.
- **Oxium (native Android/iOS):** lazy `FlatUiNode` locators, embedded `NetMock` for in-process 3-plane mobile Oracles, `open_deep_link()` sync barriers, and bounded `scrollPolicy` for virtualized mobile lists.
- **`pytest`:** collection-time capability pruning (replacing stale `@skipif` tags) and omnichannel dual-runtime tests (mobile buyer + web admin in one scenario).
- **Selenium 4 & Robot Framework:** lazy `SeleniumSlot` Facets with WebDriver BiDi causal capture, or a thin Robot keyword bridge (`Setup Intent` / `Target Intent` / `Verify Oracle`).

---

## When *Not* to Use ICM

Use the simplest pattern that fits your project:

- Small, single-surface apps (`< 40` tests) where plain Playwright/pytest fixtures or simple Page Objects are faster to read and write.
- Pure visual/canvas apps (WebGL, 3D games) where structured accessibility/UI trees don't exist.

---

## Explore the Full Spec & Examples

Everything—the formal model, complexity bounds, ADRs (`0001`–`0007`), zero-dependency TypeScript & Python reference kernels, and domain-sliced examples for **Playwright**, **`pytest`**, **Oxium**, **Selenium 4**, and **Robot Framework**—is open source (MIT):

- **Repository:** [github.com/mstieblov/icm-pattern](https://github.com/mstieblov/icm-pattern)
- **Archived DOI:** [10.5281/zenodo.25730735](https://doi.org/10.5281/zenodo.25730735)

I'd genuinely love pushback from other QA and architecture engineers: what breaks first in your own test suites, and where would you push back on this design?
