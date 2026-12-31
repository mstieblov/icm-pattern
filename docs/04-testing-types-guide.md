# 04 — Building Different Types of Tests with `ICM`

One advantage of separating **Intents**, **Bindings**, **Facets**, and **Oracles** is that different layers of the test pyramid reuse the same domain contracts instead of maintaining separate helper libraries per test type.

---

## Quick Selection Matrix

| Test Type | What You Call | Transport Used | Causal Envelope | Recommended Scope |
| :--- | :--- | :--- | :--- | :--- |
| **Focused E2E** | `setup()` $\rightarrow$ `target()` $\rightarrow$ `verify()` | `api`/`seed` setup + `ui` target | Full (3-plane) | Default for most UI tests |
| **Full-Journey / Omnichannel E2E** | Multiple chained `target()` calls | `ui` across 1+ drivers/actors | Full (3-plane) | Critical smoke paths & handoffs |
| **Negative / Rejection** | `setup()` $\rightarrow$ `targetExpectRejection()` | `ui` (or `api` with lock) | Full (captures `4xx`/GraphQL errors) | Business rule rejections (no `try/catch`) |
| **API / Service Contract** | `execute(..., lockedTransport: 'api')` | `api` only (no browser/device) | Protocol + schema | Fast CI gate for backend transitions |
| **Component / Isolated UI** | Direct `Facet.bind(surface)` + stubs | Mocked UI only (`route()` / `NetMock`) | Surface + console (protocol optional) | Fast widget/state verification |
| **Visual / A11y / Perf** | `setup()` $\rightarrow$ navigate $\rightarrow$ audit | `api` setup + `ui` capture | Optional | Snapshot, contrast, ARIA, timing checks |
| **Agentic / Exploratory** | MCP-projected `Intent` tools | `setup`/`target` via agent | Full | Discovery, triage, regression drafting |

---

## 1. End-to-End (E2E) Flows

### A. Focused E2E (Default)
Use `setup()` for every precondition leading up to the behavior you care about, and `target()` only for the transition under test:

```ts
await flow.setup(Authenticate, creds);
const cart = await flow.setup(AddToCart, { sku: 'SHOE-42', qty: 1 });
const order = await flow.target(SubmitOrder, { cartId: cart.cartId, cardToken });
await flow.verify(OrderConfirmedOracle, order);
```

* Keeps failures pointed straight at the broken feature instead of an unrelated setup screen.
* Automatically runs `syncBarrier` after API setup and unwinds `compensate()` in reverse (`LIFO`) order on teardown.

### B. Full-Journey / Multi-Actor E2E (Smoke Paths)
Chain multiple `target()` calls when the **handoff between steps or surfaces** is the behavior under test:

```python
# Mobile buyer (Oxium) submits an order
order = buyer_icm.target(SubmitOrder, SubmitOrderIn(cart_id=cart.cart_id, card_token="tok_valid"))
buyer_icm.verify(order_ok_oracle, order)

# Web admin (Playwright) approves that exact order ID
approval = admin_icm.target(ApproveFlaggedOrder, ApproveFlaggedOrderIn(order_id=order.output.value.order_id))
admin_icm.verify(approval_ok_oracle, approval)
```

### C. Negative / Rejection Flows
Use `targetExpectRejection(...)` instead of wrapping `target()` in `try/catch`:

```ts
const rej = await flow.targetExpectRejection(SubmitOrder, {
  cartId: cart.cartId,
  cardToken: 'tok_expired',
});
await flow.verify(createOrderRejectedOracle('CARD_EXPIRED'), rej);
```

* Keeps the Causal Envelope open so expected `402`/`422` or GraphQL `errors[]` payloads are verified cleanly.
* Prevents happy-path postconditions (like `OrderConfirmed`) from entering the `StateLedger`.

---

## 2. API / Protocol Tests

Reuse the exact same `Intent` contracts and `api` bindings with `lockedTransport: 'api'`—no browser or simulator launched:

```ts
const res = await registry.execute(
  AddToCart,
  { traits: { platform: 'web' }, posture: 'TARGET', driver },
  { sku: 'SHOE-42', qty: 1 },
  'api', // lock directly to protocol transport
);
```

What you gain:
* API setup helpers and API tests are the **same single implementation** (no drift between `api-helpers.ts` and `tests/api/*.spec.ts`).
* Input/output schemas and GraphQL `HTTP 200`-with-`errors[]` classification apply uniformly.

---

## 3. Component / Isolated UI Tests

For component tests (Playwright Component Testing, Storybook, React Native / Oxium hermetic mode):
* Stub network responses (`page.route(...)` on web or `net.stub(...)` in Oxium).
* Bind the stateless **`Facet`** directly—no `StateLedger` or full-app `setup()` needed:

```ts
const facet = CheckoutPaymentFacet.bind(page);
const outcome = await facet.submitPayment('tok_visa_expired');
expect(outcome.kind).toBe('rejected');
```

Because `Facet` slots carry no session state and do not extend a `BasePage`, they work identically in component mounts and full E2E runs.

---

## 4. Visual, Accessibility & Performance Checks

Use `ICM` to land deterministically on the exact state you want to inspect, then run the specialized check:

* **Visual regression:** `flow.setup(Authenticate)` $\rightarrow$ `flow.setup(AddToCart)` $\rightarrow$ navigate to `/checkout` $\rightarrow$ capture screenshot (Ambient guards clear cookie/promo overlays first so diffs stay clean).
* **Accessibility (a11y):** Run axe / ARIA tree checks after `flow.verify(Oracle)` confirms the UI is actually in its settled post-transition state.
* **Performance / Latency:** Read `evidence.durationMs` and causal mutation counts directly from `TransitionEvidence` (or Oxium's Perfetto/HAR ring buffer on mobile).

---

## 5. AI / Agentic Exploratory Testing

For exploratory runs or test authoring, project registered `Intent` contracts into MCP tool descriptors (`projectIntentsToMcpTools(...)`):
* Agents compose high-level domain actions (`icm_setup_AddToCart`, `icm_target_SubmitOrder`) instead of burning tokens guessing low-level clicks.
* Preconditions and postconditions guide valid transition paths automatically.
* Once a useful journey is discovered, save it as a normal deterministic test spec so CI runs it at Tier 1 with `0` LLM tokens.

---

## Practical Rule of Thumb

* Put **test order and business intent** in `tests/`.
* Put **state rules** (`preconditions` / `postconditions` / `invalidates`) in `intents/`.
* Put **single-surface interactions** in stateless `Facets`—never hide multi-screen journeys inside one Facet.
* Put **assertions across UI, network, and console errors** in reusable `Oracles`.
