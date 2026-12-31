# Research 02 — Architectural Winnings: UI-Only Mode vs. Multi-Transport Mode

## The Core Question

> *"Does `ICM` require direct backend API/seed access to beat `POM`—or what are the exact winnings when operating strictly through a UI automation layer (such as black-box Playwright, Selenium, or mobile UI)?"*

A common misconception is equating `ICM` primarily with API setup shortcuts. In reality, **five of `ICM`'s six structural advantages operate purely inside a 100% black-box UI layer**, without a single direct backend API credential or database seed. Multi-transport (`api` / `seed`) is an **additive progressive optimization** layered on top without changing a single line of any test file.

---

## 1. Capability & Winning Matrix Across Adoption Modes

| Architectural Dimension | Classical `POM` (UI-Only) | `ICM` Mode A: **100% UI-Only** (Black-Box UI) | `ICM` Mode B: **Multi-Transport** (UI + API / Seed / Deep-Link) |
| :--- | :--- | :--- | :--- |
| **Multi-Brand / Locale Scaling** | $O(B \cdot L)$ subclassing or `if/else` | **$O(F + \Delta)$ Trait Specificity** (Full Win) | **$O(F + \Delta)$ Trait Specificity** (Full Win) |
| **Cross-Platform Test Reuse (Web + iOS + Android)** | Separate test suites per platform | **100% shared specs & Intents** across Web/Mobile UI bindings | **100% shared specs & Intents** |
| **Ambient Async Overlays (Cookies, Promos, OS Dialogs)** | Scattered `if (visible)` checks | **Trait-scoped Ambient Guards** (Full Win) | **Trait-scoped Ambient Guards** (Full Win) |
| **Causal Protocol Oracles (`4xx/5xx` & Trace IDs)** | Blind `30s` DOM timeouts | **Passive Browser/Proxy Capture** (Full Win in Playwright, Oxium, BiDi!) | **Passive Capture + Direct Contract Validation** |
| **AI Drift Recovery vs. P0 Bug-Masking Protection** | Unbounded healing masks P0 bugs | **`SETUP` UI heals elastically; `TARGET` UI enforces strict anti-masking + emits `.icm.patch`** | Same safety + fewer UI steps exposed to drift |
| **Precondition Execution Speed & Flake Surface** | Slow: $k \cdot t_{\text{ui}}$, survival $(1-q)^k$ | Standard UI speed (mitigated by Ambient Guards & Tier-2 elastic `SETUP`) | **5x–20x Speedup:** $(k-1)t_{\text{api}} + t_{\text{ui}}$, survival $\approx 1 - q$ |

---

## 2. Why Causal Oracles Still Work in 100% Black-Box UI Mode

A crucial systems insight: **observing protocol causality does not require calling backend APIs directly**.

When a black-box UI test runs in **Playwright** (`page.on('response')`), **Selenium 4 WebDriver BiDi** (`network.responseCompleted`), or **Oxium** (embedded `NetMock` HTTPS/WS proxy):
1. Every action remains 100% UI-driven (real clicks/taps on real rendered controls).
2. The `ICM` Causal Envelope passively records the application's *own* outbound XHR/fetch/gRPC-Web/REST traffic and console/runtime exceptions during `flow.target(...)`.
3. `OrderConfirmedOracle` verifies both the rendered receipt **and** that the UI click genuinely produced `POST /orders -> 201` with zero JS exceptions—even in restricted enterprise environments where QA has zero direct API tokens.

---

## 3. Why `SETUP` vs. `TARGET` Still Matters When Both Use `transport: 'ui'`

Even when every registered binding uses `transport: 'ui'`, distinguishing `flow.setup(...)` from `flow.target(...)` changes runtime semantics in two critical ways:

1. **Asymmetric Agentic Elasticity:**
   * If a cosmetic refactor renames a login button or navigation link during `flow.setup(AuthenticateCustomer)` (when the test is actually verifying `SubmitOrder`), **Tier-2 Agentic Resolution** is permitted broader recovery elasticity so 400 downstream checkout tests do not halt over an upstream header tweak—while emitting a single `.icm.patch` for the login facet.
   * Once execution enters `flow.target(SubmitOrder)`, **strict `ADR-0002` Anti-Masking Guardrails** lock down: no route workarounds, no bypassing disabled states, and mandatory causal mutation verification.
2. **Zero-Refactor Progressive Acceleration:**
   * Teams can migrate or author a suite 100% in UI-only mode on Day 1.
   * On Day 30, adding a single 15-line `transport: 'api'` binding for `AuthenticateCustomer` or `PopulateCart` instantly accelerates 1,000 existing tests across every brand **with zero edits to any test file**.

---

## 4. What About Host Tools Whose Driver Layer Is Strictly UI-Only?

Tools differ in whether their *driver binary* bundles an HTTP client/proxy:
* **Bundled UI + Network Drivers:** Playwright (`page` + `APIRequestContext`), Oxium (`AppDriver` + `NetMock` proxy).
* **Pure UI Drivers:** Classic Selenium WebDriver, Appium (`UiAutomator2` / `XCUITest`).

Because `ICM` defines `Transport` at the **host-language binding layer** rather than inside the UI driver itself:
* In `pytest + Selenium` or `pytest + Appium`, `transport: 'ui'` uses `WebDriver`, while `transport: 'api'` simply uses standard Python `httpx` / `requests` paired with cookie injection or mobile deep-linking (`driver.get("myapp://cart/hydrated")`).
* Thus, **a "UI-only driver" never restricts `ICM` to UI-only execution**—unless the test environment itself forbids external HTTP setup calls, in which case `ICM` runs cleanly in **Mode A (100% UI-Only)** above.
