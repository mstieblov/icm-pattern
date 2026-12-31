# Research 03 — Mobile Physics and `ICM` Architecture for Oxium & Appium

## 1. Why Mobile UI Physics Breaks Web-Centric Patterns

Patterns designed around HTML DOM trees fail on Native Android (Jetpack Compose / View), Native iOS (SwiftUI / UIKit), and React Native unless hardened against three mobile-specific physical constraints:

### A. Viewport Virtualization (Off-Screen Nodes Do Not Exist)
In browser DOMs, below-the-fold controls almost always exist in memory (`document.querySelector` resolves them prior to scrolling). In mobile toolkits (`LazyColumn`, `RecyclerView`, `UICollectionView`, SwiftUI `List`, React Native `FlashList`), **off-screen cells are unmounted and absent from the UI hierarchy** (both Oxium's `FlatUiNode` arena and Appium's XML dump).

* **Hardening Requirement for `ICM`:** A mobile `SemanticSlot` must support an optional declarative **Spatial Discovery Policy** (`scrollPolicy: { direction, maxSwipes }`). Under `ADR-0002`, Tier-1 and Tier-2 **must exhaust declared spatial scrolling** before classifying a missing `TARGET` control as `PRODUCT_DEFECT_SUSPECTED`.

### B. System & Lifecycle Ambient Interrupts
Mobile apps experience asynchronous interrupts outside the application's own view tree:
* OS runtime permission alerts (`Allow Notifications`, `Precise Location`, iOS App Tracking Transparency)
* Soft-keyboard occlusion hiding bottom primary CTAs
* Biometric / Passkey system sheets and push notification banners
* Cold-start vs. warm-resume state caching (`onResume` / `sceneWillEnterForeground`)

`ICM`'s trait-scoped **Ambient Layer** (`{ platform: 'ios' }` vs. `{ platform: 'android' }`) isolates OS interrupt handlers cleanly outside business Facets.

### C. Dual-OS Topology Divergence (`platform` as a First-Class Trait Axis)
In mobile `POM`, teams either maintain parallel `AndroidCheckoutPage` / `IOSCheckoutPage` trees or litter single classes with `@AndroidFindBy` / `@iOSXCUITFindBy` annotations plus `if (isIOS)` flow branches (e.g., Apple Pay sheet vs. Google Pay sheet, iOS navigation bar back vs. Android hardware/gesture back).

In `ICM`, `platform: 'android' | 'ios'` is simply an axis in `RuntimeTraits`:
* Shared cross-platform flows bind once at `{ brand: 'B' }` (particularly effective for React Native or shared accessibility-ID apps).
* Platform-divergent flows override surgically at `{ brand: 'B', platform: 'ios' }` without touching shared Intents or test specs.

---

## 2. Comparative Fit: **Oxium** vs. **Appium** Under `ICM`

| Architectural Subsystem | **Oxium + `ICM`** (Rust Binary IPC + Embedded `NetMock`) | **Appium + `ICM`** (W3C WebDriver HTTP + UiAutomator2 / XCUITest) |
| :--- | :--- | :--- |
| **Tier-1 Facet Latency** | **`2–8 ms`** (`16B FrameHeader + 48B FlatUiNode` socket arena) | `400–1800 ms` per W3C HTTP + XML serialization round-trip |
| **Quiescence / Auto-Wait** | Native 2-tier `XXH3` structural + ROI visual + `NetMock` idle gates | Polling `WebDriverWait` (fragile on animations) |
| **`SETUP` State Hydration** | `app.open_deep_link(...)` + `NetMock` (`net.stub(...)`) or API seed | Host HTTP client (`httpx`/`fetch`) + `mobile: deepLink` (*saves 15–30s/test!*) |
| **3-Plane Causal Oracles** | **Native 3/3 Planes:** `FlatUiNode` + embedded `NetMock` HTTPS/WS proxy + zero-I/O Perfetto/HAR ring buffer | **1.5/3 Planes Out-of-Box:** Surface + Logcat/Syslog; Protocol plane requires external MITM proxy |
| **Tier-2 Drift Snapshot** | **`< 5 ms` compact semantic digest** (`oxium mcp` style, ~20x fewer tokens + `XXH3` hash) | Verbose `15k–40k` token XML `page_source` (requires XML-to-semantic pruning pass first) |

---

## 3. Oxium + `ICM` Reference Architecture (`pytest`)

Oxium's internal architecture aligns almost 1-to-1 with `ICM`'s four primitives (`AppDriver` lazy `ElementLocator`s $\rightarrow$ Stateless Facets; `NetworkController` / `NetMock` $\rightarrow$ Causal Envelope & `SETUP` stubs; `FlatUiNode` semantic digest $\rightarrow$ Tier-2 Slot Verifier):

```python
# bindings/facets/oxium_checkout_facet.py
from oxium import AppDriver, expect
from icm import SemanticContract, MobileSlot

class OxiumPaymentFacet:
    pay_cta = MobileSlot(
        locate=lambda app: app.id("checkout_pay_btn"),
        scroll_policy={"max_swipes": 4, "dy": -500},
        contract=SemanticContract(role="button", intent="Confirm and pay order", must_be_enabled=True),
    )

    @classmethod
    def tap_pay(cls, app: AppDriver) -> None:
        locator = cls.pay_cta.resolve(app)  # Tier 1 lazy handle + bounded scrollUntilVisible
        expect(locator).to_be_enabled()
        locator.tap()  # Settled automatically by Oxium XXH3 + NetMock quiescence
```

```python
# bindings/submit_order_oxium.py
@registry.bind(SubmitOrder, transport="ui", traits={"brand": "brand-b", "platform": "android"})
def submit_order_android(ctx: OxiumContext, payload: SubmitOrderIn) -> OrderReceipt:
    OxiumPaymentFacet.tap_pay(ctx.app)
    receipt_text = ctx.app.id("order_confirmation_code").text()
    return OrderReceipt(order_id=receipt_text)
```

**Why `ICM` upgrades Oxium's standard `POM` pattern:**
1. **Hermetic / Hybrid `SETUP` Acceleration:** `flow.setup(PopulateCart)` configures `net.stub(...)` or calls the staging API and triggers `app.open_deep_link("brandb://checkout")` (satisfying the **Split-Brain Synchronization Barrier** from `Research 01`).
2. **Zero-Config Causal Oracles on Mobile:** Because Oxium already routes device HTTPS and `ws:///wss://` traffic through its per-device `hyper + rustls` `NetMock` proxy, `ICM`'s Causal Envelope inspects intercepted `POST /v2/orders` requests directly in-process—bringing Playwright-grade network causality to native iOS and Android without brittle external MITM certificates.
3. **Token-Minimal Tier-2 Drift Recovery:** When `app.id("checkout_pay_btn")` misses after a mobile UI refactor, Tier 2 reads Oxium's `FlatUiNode` semantic digest (`recommended_selector` + role + enabled bit) in `< 5 ms` (~600 tokens instead of 30,000 XML tokens), blocks healing if the CTA is disabled/absent, or emits a `.icm.patch` diff.

---

## 4. Appium + `ICM`: Rescuing Legacy Mobile Suites

For teams locked into Appium (`UiAutomator2` / `XCUITest`), `ICM` delivers disproportionate latency and stability ROI:

1. **Eliminating 80% of W3C HTTP Round-Trips via `SETUP` Offloading:** Appium's biggest tax is executing 15–25 sequential W3C HTTP commands just to log in, dismiss onboarding, search a product, and reach checkout. Moving preconditions into `flow.setup(...)` via Python/Node API calls + `driver.execute_script("mobile: deepLink", ...)` eliminates 15–30 seconds of flaky UI driving per test.
2. **XML Semantic Pruning Adapter for Tier 2:** Never feed raw `driver.page_source` XML directly to an LLM. An `ICM` Appium adapter strips layout wrapper containers (`android.widget.FrameLayout` / `XCUIElementTypeOther` with empty labels and `clickable=false`), projecting a ~1.5 KB compact accessibility YAML structurally identical to Playwright's `ariaSnapshot()`.
