# Intent Contract Model (`ICM`)

[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25730735-blue)](https://doi.org/10.5281/zenodo.25730735)

<p align="center">
  <img src="assets/icm-banner.jpg" alt="Intent Contract Model (ICM) Banner" width="100%" />
</p>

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

**No external package required:** Each example under `examples/` is completely self-contained and owns its own small base interfaces inside `src/`—test authors only import `Intent`s, `Oracle`s, and the test fixture.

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
  async execute({ driver: { page }, checkpoint }, input) {
    await page.goto('/checkout');
    await checkpoint('payment-compliance');
    const result = await CheckoutPaymentFacet.bind(page).submitPayment(input.cardToken);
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
  order: 10, // canonical order: dominance -> order -> id
  checkpoints: {
    // Additive side effect only — input/output stay immutable (ADR-0008)
    'payment-compliance': async ({ driver: { page } }) => {
      await page.getByTestId('terms-v2-consent-checkbox').check();
    },
  },
});
```

For setup bindings that mutate backend state, register **idempotent cleanup before the risky boundary** so partial failures still roll back cleanly in reverse (`LIFO`) order:

```ts
registry.register({
  id: 'cart:api-setup',
  intent: AddToCart,
  transport: 'api',
  traits: {},
  async execute({ driver: { request }, shardNamespace, registerCleanup }, input) {
    const idempotencyKey = `${shardNamespace}:${input.sku}`;
    // Registered BEFORE the network call; tolerant of 404 if creation failed mid-way (ADR-0008)
    registerCleanup(() => request.delete(`/api/cart/by-key/${idempotencyKey}`));

    const resp = await request.post('/api/cart/items', {
      data: { ...input, idempotencyKey },
    });
    if (!resp.ok()) throw new Error(`AddToCart failed: HTTP ${resp.status()}`);
    return (await resp.json()) as { cartId: string; totalItems: number };
  },
  async syncBarrier({ driver: { page } }) {
    await page.goto('/checkout');
  },
});
```

## Real-World Test Examples

### Focused E2E Checkout (Playwright / TypeScript)

```ts
test('customer can complete checkout with a valid card', async ({ flow }) => {
  await flow.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await flow.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

  const order = await flow.target(SubmitOrder, {
    cartId: cart.cartId,
    cardToken: 'tok_visa_valid',
  });

  await flow.verify(OrderConfirmedOracle, order);
});
```

### Typed Negative / Rejection Flow (No `try/catch`)

```ts
test('shows a structured rejection when card is expired', async ({ flow }) => {
  await flow.setup(Authenticate, { email: 'qa@example.com', password });
  const cart = await flow.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });

  const rejection = await flow.targetExpectRejection(SubmitOrder, {
    cartId: cart.cartId,
    cardToken: 'tok_visa_expired',
  });

  await flow.verify(createOrderRejectedOracle('CARD_EXPIRED'), rejection);
});
```

### Multi-Step UI Flow (Catalog Search → Add to Cart)

```ts
test('customer can search and add a product to cart via UI', async ({ flow }) => {
  await flow.setup(Authenticate, { email: 'qa@example.com', password });

  const found = await flow.target(SearchProduct, { query: 'running shoes' });
  expect(found.output.matchCount).toBeGreaterThan(0);

  const added = await flow.target(AddToCart, { sku: found.output.firstSku, qty: 1 });
  expect(added.output.totalItems).toBe(1);
  expect(added.consoleFaults).toEqual([]);
});
```

### Omnichannel Mobile + Web (`pytest` + Oxium + Playwright)

```python
def test_admin_approves_mobile_order(buyer, admin):
    buyer.setup(Authenticate, AuthIn(email="buyer@example.com", password="secret"))
    cart = buyer.setup(AddToCart, AddToCartIn(sku="SHOE-42", qty=1))
    order = buyer.target(SubmitOrder, SubmitOrderIn(cart_id=cart.cart_id, card_token="tok_valid"))
    buyer.verify(order_confirmed_oracle, order)

    approval = admin.target(
        ApproveFlaggedOrder,
        ApproveFlaggedOrderIn(order_id=order.output.value.order_id),
    )
    admin.verify(order_approved_oracle, approval)
```

## How AI Fits Without Hiding Bugs

- **Steady-state CI runs at Tier 1** using locked native locators (`0` LLM tokens).
- Only when a locator misses does **Tier 2** inspect a compact accessibility / `FlatUiNode` digest.
- **Anti-masking guardrail:** if a `TARGET` button is missing or disabled, Tier 2 fails immediately instead of routing around the defect.
- **Heal-Verify-Lock (causal delta + PR review):** a declarative JSON `.icm.patch` is promoted **only if** the Oracle passes *and* a verifiable causal delta occurred (backend mutation, state transition, or distinct post-action UI state)—and always as a **human-reviewed PR proposal**, never a silent auto-commit.

## State Integrity & Partial Failures

- Unexpected failures mark the `StateLedger` **`TAINTED`** so downstream dependent steps fail fast instead of assuming stale state holds (LIFO cleanup still runs).
- Expected rejections via `targetExpectRejection()` are valid domain outcomes and **do not** taint the ledger.
- Every critical user-facing `Intent` used in `SETUP` elsewhere must have at least one dedicated `TARGET` test so fast setup never hides a broken UI flow.

## Graduation Levels (`L1` → `L4`)

You don't need every layer on Day 1 — see [08 — Graduation & Adoption Levels](docs/08-adoption-levels.md):

| Level | Focus |
| :--- | :--- |
| **L1 — Core** | `SETUP`/`TARGET` posture, typed rejections, 3-plane Oracles |
| **L2 — Composition & Safety** | `Intent`/`Facet`/`Binding`, `AmbiguityError`, non-mutating checkpoints, `syncBarrier`, `TAINTED` ledger, pre-boundary `registerCleanup` |
| **L3 — Gates & Conformance** | `diagnoseMatrix`, [`conformance/`](conformance/) JSON suite, GraphQL classifiers, `scrollPolicy`, Flight Recorder |
| **L4 — Guarded AI** | Tier-2 drift resolver, dedup cache, patch AST allowlist, causal-delta Heal-Verify-Lock (PR-only) |

## When *Not* to Use `ICM`

Use the simplest pattern that fits your project:

- Small, single-surface apps (`< 40` tests) where plain Playwright / `pytest` fixtures or simple Page Objects are faster to read and write.
- Pure visual/canvas apps (WebGL, 3D games) where structured accessibility/UI trees don't exist.

## Core Ideas

- **Intents over Screens (`I`):** Actions are modeled as typed state transitions (`In -> Out`, with optional `ok | rejected` outcomes and active precondition checks) rather than page classes.
- **Context-Resolved Adapters (`C`):** Implementation bindings match active runtime context (`platform`, `viewport`, `tier`, `flags`, `locale`, `brand`) by specificity—and stay empty (`{}`) on single-product suites.
- **Setup vs. Target Posture (`R`):** `setup()` can use fast API/seed paths with a client `syncBarrier` and automatic reverse-order (`LIFO`) cleanup. `target()` runs through the real UI at native driver speed (`0` LLM tokens in CI). If a locator drifts, Tier-2 resolution uses compact accessibility/`FlatUiNode` snapshots, refuses to bypass missing or disabled controls, and proposes a declarative JSON `.icm.patch` for PR review only after a causal-delta Oracle passes.
- **3-Plane Oracles (`O`):** Postconditions verify rendered UI, causal REST/GraphQL mutations (including `HTTP 200` GraphQL errors), and console faults together—even in black-box UI-only mode.

For the full trade-off analysis, complexity math, and edge-case hardening, see [`research/`](research/) and [`docs/adr/`](docs/adr/).

## Stack Compatibility

`ICM` runs cleanly alongside whatever runner and driver fits your stack:

| Stack | Role | Details |
| :--- | :--- | :--- |
| **Playwright** | Web driver & TS runner | [Playwright Blueprint](docs/03-playwright-integration.md) · [Domain-Sliced Example](examples/playwright/README.md) |
| **Oxium** | Native mobile engine (Rust) | [Mobile Guide](docs/06-mobile-oxium-and-appium.md) · [Example](examples/oxium/README.md) |
| **`pytest`** | Python runner (Web + Mobile) | [Omnichannel Example](examples/pytest/README.md) |
| **Selenium 4** | Web driver (BiDi / Classic) | [Selenium 4 Example](examples/selenium/README.md) · [Framework Matrix](docs/07-cross-framework-matrix.md) |
| **Robot Framework** | Keyword ATDD runner | [Robot Example](examples/robot/README.md) · [Framework Matrix](docs/07-cross-framework-matrix.md) |

## Repository Guide

- **Normative Spec (`spec/`):** [ICM-SPECIFICATION.md](spec/ICM-SPECIFICATION.md) — single source of truth (Core vs. Extensions, RFC keywords, execution state machine, AI permissions, error taxonomy)
- **Research (`research/`):** [01 — Formal Model, Complexity & Soundness Proofs](research/01-formal-model-and-complexity.md)
- **Docs (`docs/`):** [01 — Where `POM` Hits Its Ceiling](docs/01-why-pom-breaks.md) · [02 — Core `ICM` Architecture](docs/02-icm-core-architecture.md) · [03 — Playwright Integration](docs/03-playwright-integration.md) · [04 — Building Different Types of Tests](docs/04-testing-types-guide.md) · [05 — UI-Only vs. Multi-Transport](docs/05-ui-only-vs-multi-transport.md) · [06 — Mobile: Oxium & Appium](docs/06-mobile-oxium-and-appium.md) · [07 — Cross-Framework Matrix](docs/07-cross-framework-matrix.md) · [08 — Adoption Levels (`L1`–`L4`)](docs/08-adoption-levels.md)
- **Conformance (`conformance/`):** [`icm-conformance.v1.json`](conformance/icm-conformance.v1.json) + executable TS & Python runners ([README](conformance/README.md))
- **ADRs (`docs/adr/`):** [0001 Trait Specificity](docs/adr/0001-trait-specificity-over-inheritance.md) · [0002 Tiered JIT & Guardrails](docs/adr/0002-tiered-jit-and-anti-masking-guardrails.md) · [0003 Causal Oracles](docs/adr/0003-causal-envelopes-and-multi-signal-oracles.md) · [0004 Sync & Virtualization](docs/adr/0004-architectural-hardening-composition-sync-and-virtualization.md) · [0005 Outcomes & Saga Rollback](docs/adr/0005-outcomes-state-ledger-and-saga-compensation.md) · [0006 Patch AST Security](docs/adr/0006-patch-ast-security-and-heal-verify-lock.md) · [0007 Protocol Classifiers & Doctor](docs/adr/0007-protocol-classifiers-checkpoints-and-matrix-doctor.md) · [0008 Hardening Invariants](docs/adr/0008-conformance-and-hardening-invariants.md)
- **Examples (`examples/`):** [`playwright/`](examples/playwright/README.md) · [`pytest/`](examples/pytest/README.md) · [`oxium/`](examples/oxium/README.md) · [`selenium/`](examples/selenium/README.md) · [`robot/`](examples/robot/README.md)

## License

[MIT](LICENSE) — Mykhailo Stieblov (`mstieblov`)
