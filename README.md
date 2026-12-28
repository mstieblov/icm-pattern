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

## Side-by-Side: Inheritance (`POM`) vs. Strategy Composition (`ICM`)

In **`POM`**, variants often turn into subclasses or branching inside a stateful screen object:

```ts
class BaseCheckoutPage {
  constructor(protected readonly page: Page) {}
  async pay(cardToken: string) {
    await this.page.getByLabel('Card number').fill(cardToken);
    await this.page.getByTestId('checkout-submit-btn').click();
  }
}

class TermsV2CheckoutPage extends BaseCheckoutPage {
  async pay(cardToken: string) {
    await this.page.getByTestId('terms-v2-consent-checkbox').check();
    await super.pay(cardToken);
  }
}
```

In **`ICM`**, the base checkout flow stays untouched. Variants compose via a typed strategy (`Binding`) or a named mid-flow checkpoint interceptor:

```ts
registry.register({
  id: 'checkout:ui-web',
  intent: SubmitOrder,
  transport: 'ui',
  traits: { platform: 'web' },
  async execute(ctx, input) {
    await ctx.driver.page.goto('/checkout');
    await ctx.checkpoint('payment-compliance');
    const result = await CheckoutPaymentFacet.bind(ctx.driver.page).submitPayment(input.cardToken);
    return result.kind === 'rejected'
      ? rejectedOutcome(result.code, result.message)
      : okOutcome(result);
  },
});

registry.registerInterceptor({
  id: 'checkout:terms-v2-consent',
  intent: SubmitOrder,
  transport: 'ui',
  traits: { flags: ['terms_v2'] },
  checkpoints: {
    'payment-compliance': async (ctx) => {
      await ctx.driver.page.getByTestId('terms-v2-consent-checkbox').check();
    },
  },
});
```

## Real-World Test Examples

### Focused E2E Checkout (Playwright / TypeScript)

```ts
test('customer can complete checkout with a valid card', async ({ icm }) => {
  await icm.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await icm.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

  const order = await icm.target(SubmitOrder, {
    cartId: cart.cartId,
    cardToken: 'tok_visa_valid',
  });

  await icm.verify(OrderConfirmedOracle, order);
});
```

### Typed Negative / Rejection Flow (No `try/catch`)

```ts
test('shows a structured rejection when card is expired', async ({ icm }) => {
  await icm.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await icm.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

  const rejection = await icm.targetExpectRejection(SubmitOrder, {
    cartId: cart.cartId,
    cardToken: 'tok_visa_expired',
  });

  await icm.verify(createOrderRejectedOracle('CARD_EXPIRED'), rejection);
});
```

### Multi-Step UI Flow (Catalog Search → Add to Cart)

```ts
test('customer can search and add a product to cart via UI', async ({ icm }) => {
  await icm.setup(Authenticate, { email: 'qa@example.com', password });

  const found = await icm.target(SearchProduct, { query: 'running shoes' });
  expect(found.output.matchCount).toBeGreaterThan(0);

  const added = await icm.target(AddToCart, { sku: found.output.firstSku, qty: 1 });
  expect(added.output.totalItems).toBe(1);
  expect(added.consoleFaults).toEqual([]);
});
```

### Omnichannel Mobile + Web (`pytest` + Oxium + Playwright)

```python
def test_admin_approves_mobile_order(buyer_icm, admin_icm):
    buyer_icm.setup(Authenticate, AuthIn(email="buyer@example.com", password="secret"))
    cart = buyer_icm.setup(AddToCart, AddToCartIn(sku="SHOE-42", qty=1))
    order = buyer_icm.target(SubmitOrder, SubmitOrderIn(cart_id=cart.cart_id, card_token="tok_valid"))
    buyer_icm.verify(order_confirmed_oracle, order)

    approval = admin_icm.target(
        ApproveFlaggedOrder,
        ApproveFlaggedOrderIn(order_id=order.output.value.order_id),
    )
    admin_icm.verify(order_approved_oracle, approval)
```

## How AI Fits Without Hiding Bugs

- **Steady-state CI runs at Tier 1** using locked native locators (`0` LLM tokens).
- Only when a locator misses does **Tier 2** inspect a compact accessibility / `FlatUiNode` digest.
- **Anti-masking guardrail:** if a `TARGET` button is missing or disabled, Tier 2 fails immediately instead of routing around the defect.
- If a locator was simply renamed, **Tier 3** stages a declarative JSON `.icm.patch`—and writes it **only if** the downstream Causal Oracle passes.

## When *Not* to Use `ICM`

Use the simplest pattern that fits your project:

- Small, single-surface apps (`< 40` tests) where plain Playwright / `pytest` fixtures or simple Page Objects are faster to read and write.
- Pure visual/canvas apps (WebGL, 3D games) where structured accessibility/UI trees don't exist.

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
