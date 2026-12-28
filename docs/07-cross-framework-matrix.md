# Research 04 — Cross-Framework Ecosystem Fit: Playwright, Selenium, `pytest`, and Robot Framework

## 1. Separating Orchestration Runners from Execution Drivers

To evaluate `ICM` scientifically across ecosystems, we must distinguish **Orchestration Runners** (which manage test discovery, parameterization, fixtures, and DSL syntax) from **Surface/Protocol Drivers** (which actuate browsers or mobile devices):

```mermaid
flowchart TD
    subgraph Runners["Orchestration Runners / Test DSLs"]
        PWTest["@playwright/test / Vitest (TS)"]
        Pytest["pytest (Python)"]
        Robot["Robot Framework (Keyword DSL)"]
    end

    subgraph Core["ICM Kernel (Language-Native Registry + Tiered JIT)"]
        ICMTS["ICM TypeScript Kernel"]
        ICMPY["ICM Python Kernel"]
    end

    subgraph Drivers["Execution Drivers (Web & Mobile Transports)"]
        PW["Playwright (Web / Electron / Mobile Web)"]
        OX["Oxium (Native Android / iOS / RN + NetMock)"]
        SE["Selenium 4 (Classic W3C & WebDriver BiDi)"]
        AP["Appium (UiAutomator2 / XCUITest)"]
    end

    PWTest --> ICMTS
    Pytest --> ICMPY
    Robot -->|"Dynamic PythonLibCore"| ICMPY

    ICMTS --> PW
    ICMTS --> OX
    ICMPY --> PW
    ICMPY --> OX
    ICMPY --> SE
    ICMPY --> AP
```

Because `ICM` Intent Contracts are pure data/transition schemas, **the same test scenario can target Web (`Playwright`/`Selenium`) and Native Mobile (`Oxium`/`Appium`) simply by switching the `platform` trait coordinate**.

---

## 2. Master 6-Stack Architectural Fit Matrix

| Ecosystem | Role | Trait Matrix Wiring | `SETUP` Fast-Path | Ambient Interrupts | 3-Plane Causal Oracles | Tier-2 Drift Substrate | Overall `ICM` Synergy |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Playwright** | Web Driver (+ TS Runner) | `projects[].use` + `test.extend` | Native `APIRequestContext` + `storageState` | Native `page.addLocatorHandler` | **3/3 Native** (`response` + `pageerror` + DOM) | Native `ariaSnapshot()` YAML (~2 KB) | **S-Tier (Web Reference)** |
| **Oxium** | Mobile Engine (Rust + Py/TS/Kt) | `oxium.toml` profiles + fixtures | `open_deep_link` + embedded `NetMock` / REST | Trait-scoped `FlatUiNode` daemon watchers | **3/3 Native** (`FlatUiNode` + `NetMock` HTTPS/WS + Perfetto/HAR) | Native `<5 ms` semantic UI digest (`oxium mcp`) | **S-Tier (Mobile Reference)** |
| **Selenium 4** | Web Driver | Runner fixtures / Grid capabilities | Host HTTP (`httpx`/`fetch`) + `addCookie` | Explicit Facet pre-action wrapper / BiDi | **3/3 on BiDi** (`network` + `log`); **1/3 on W3C Classic** | JS-injected ARIA/DOM tree projection | **A-Tier (BiDi) / B-Tier (Classic)** |
| **Appium** | Mobile Driver | Runner fixtures + Desired Caps | Host HTTP + `mobile: deepLink` (*huge latency win*) | Explicit wrapper / `autoAcceptAlerts` | **1.5/3 Native** (Surface + Logcat/Syslog; HTTP needs MITM) | Pruned `page_source` XML $\rightarrow$ compact YAML | **A-Tier ROI (Rescues slow W3C suites)** |
| **`pytest`** | Polyglot Python Runner | `conftest.py` + `pytest_collection_modifyitems` | Native `httpx` + driver sync barriers | Fixture-injected per driver | Full support (delegates to Oxium/Playwright/BiDi) | Python MCP / LLM schema tool adapter | **S-Tier Omnichannel Runner** |
| **Robot Framework** | Keyword ATDD Runner | `--variable BRAND:B --variable LOCALE:DE` | `Setup Intent` dynamic keyword | Transparent inside Python adapter | `Verify Oracle` dynamic keyword | Transparent inside Python adapter | **A-Tier (Cures `.resource` import explosion)** |

---

## 3. Deep-Dive per Ecosystem

### A. Selenium 4 (Classic W3C vs. WebDriver BiDi)
Classic Selenium `POM` (`PageFactory` / `@FindBy`) suffers from stale-element exceptions, zero network visibility, and synchronous blocking waits.
* **How `ICM` modernizes Selenium:**
  1. Drops `PageFactory` entirely in favor of lazy stateless `Facet` slot factories (`lambda driver: driver.find_element(...)`).
  2. **WebDriver BiDi Upgrade:** With Selenium 4 BiDi enabled, `ICM`'s Causal Envelope subscribes to `script.message`, `log.entryAdded`, and `network.responseCompleted`—bringing **3-plane Causal Oracles** to enterprise Selenium grids without migrating tests off Selenium.
  3. On legacy W3C-only grids where BiDi is unavailable, `CausalEnvelope` degrades cleanly to Surface-plane Oracles while retaining $N$-D Trait Specificity and `SETUP` HTTP+cookie acceleration.

### B. `pytest` (The Omnichannel Orchestrator)
`pytest` unlocks two capabilities in `ICM` that single-driver runners struggle to match:
1. **Collection-Time Capability Pruning (Zero Stale Skip Decorators):**
   In `conftest.py`, `pytest_collection_modifyitems` inspects the Intents referenced by a test against `registry.supports(intent, active_traits)`. Unsupported brand/platform combinations are deselected or marked `xfail/skip` dynamically from registry truth rather than rotting `@pytest.mark.skipif(BRAND == "C")` decorators.
2. **Multi-Surface Omnichannel Choreography in One Test:**
   A single `pytest` test can inject two `ICM` runtimes—e.g., `buyer_icm` (driving **Oxium** on Android) and `merchant_icm` (driving **Playwright** on Web Backoffice)—sharing the exact same typed domain outputs (`order.id`) across mobile and web surfaces.

```python
def test_merchant_approves_mobile_order(buyer_icm: IcmRuntime, merchant_icm: IcmRuntime) -> None:
    cart = buyer_icm.setup(PopulateCart, PopulateCartIn(sku="PRO-1", qty=1))
    order = buyer_icm.target(SubmitOrder, SubmitOrderIn(cart_id=cart.id))
    buyer_icm.verify(OrderPendingApprovalOracle, order)

    approval = merchant_icm.target(ApproveFlaggedOrder, ApproveOrderIn(order_id=order.output.order_id))
    merchant_icm.verify(OrderApprovedOracle, approval)
```

### C. Robot Framework (Eliminating Keyword & Resource-Import Hell)
In large multi-brand Robot Framework repositories, teams frequently hit **Resource File Combinatorics**:
`Resource    ../resources/${BRAND}/${LOCALE}/checkout_keywords.resource`
This leads to untyped global `${VARIABLE}` collisions, duplicated keyword files across 15 brands, and opaque runtime keyword overrides.

* **How `ICM` integrates into Robot Framework:**
  Instead of hundreds of brand-branched `.resource` files, `ICM` exposes a single **Python Dynamic Library (`IcmRobotLibrary`)**:

```robotframework
*** Settings ***
Library    icm_robot.IcmRobotLibrary    brand=${BRAND}    locale=${LOCALE}    platform=${PLATFORM}

*** Test Cases ***
Customer Can Complete Checkout
    ${cart}=     Setup Intent     PopulateCart    sku=SHOE-42    qty=1
    ${order}=    Target Intent    SubmitOrder     cart_id=${cart.id}    payment=DEFAULT
    Verify Oracle    OrderConfirmedOracle    ${order}
```

* **What happens behind those 3 readable Robot lines:**
  1. `IcmRobotLibrary` validates keyword arguments against the Python `IntentContract` dataclass/Pydantic schema at parse/run time (catching typos immediately).
  2. `Setup Intent` and `Target Intent` invoke the exact same $N$-D Trait Specificity Engine, Tier-1/Tier-2 Anti-Masking Runtime, and 3-Plane Causal Envelope over `Playwright` (`Browser` library), `Oxium`, `SeleniumLibrary`, or `AppiumLibrary`.
  3. Non-technical domain reviewers keep clean `.robot` readability while engineering eliminates `.resource` file explosion completely.
