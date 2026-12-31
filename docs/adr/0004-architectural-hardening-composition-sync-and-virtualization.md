# ADR-0004: Architectural Hardening — Trait Interceptors, Sync Barriers, and Virtualized Spatial Slots

* **Status:** Accepted (Hardens ADR-0001, ADR-0002, and Multi-Transport Execution)
* **Context:** Stress-testing `ICM` across formal state-equivalence soundness, cross-brand regional cross-cuts, and native mobile UI virtualization (Oxium / Appium)

---

## Problems Uncovered During Formal Research

1. **The Full-Override Duplication Trap (ADR-0001 Gap):**
   If `Brand B` defines a 4-step checkout binding `{ brand: 'brand-b' }` and Germany (`locale: 'de-DE'`) requires *one* extra SEPA mandate checkbox across *all* brands, full binding replacement forces `{ brand: 'brand-b', locale: 'de-DE' }` and `{ brand: 'brand-c', locale: 'de-DE' }` to duplicate each brand's entire checkout flow.
2. **The Split-Brain Setup Hazard (`Research 01`, Section 5):**
   Executing `flow.setup(PopulateCart)` over `api` mutates backend state ($\mathcal{S}_{\text{server}}$) while leaving an already-mounted SPA store or mobile app memory cache ($\mathcal{S}_{\text{client}}$) stale—causing downstream `flow.target()` UI steps to fail spuriously.
3. **Premature Defect Classification on Virtualized Mobile Lists (`Research 03`, Section 1A):**
   In Jetpack Compose `LazyColumn`, `RecyclerView`, SwiftUI `List`, and React Native `FlashList`, off-screen nodes do not exist in Oxium's `FlatUiNode` arena or Appium's XML tree until scrolled into view. Checking frame 0 alone falsely classifies off-screen `TARGET` controls as `PRODUCT_DEFECT_SUSPECTED`.
4. **Strict Total Order on Axis Weights (`Research 01`, Theorem 1):**
   Adding `platform` (`web | android | ios`) for cross-platform suites requires strictly super-increasing power-of-two weights so distinct trait subsets never collide on weight sums.

---

## Decisions

### 1. Power-of-Two Axis Weight Lattice with First-Class `platform`
Scalar trait axes use strictly super-increasing binary weights ($2^k$):

| Axis | Weight | Rationale |
| :--- | :---: | :--- |
| `flag` (per matched flag) | `32` | Active experiment / feature toggle overrides baseline |
| `brand` | `16` | Tenant / white-label product identity |
| `platform` (`web \| android \| ios`) | `8` | OS / surface architecture |
| `locale` | `4` | Regional / regulatory jurisdiction |
| `tier` | `2` | Customer entitlement (`guest \| member \| vip`) |
| `viewport` | `1` | Form factor (`desktop \| tablet \| mobile`) |

Because $2^k > \sum_{j=0}^{k-1} 2^j$, **no two distinct combinations of scalar axes can ever tie**.

### 2. Orthogonal Trait Interceptors (`before` / `after` Aspect Composition)
Alongside primary `IntentBinding` handlers, registries support **Trait Interceptors** (`IntentInterceptor`) matched by `TraitPredicate`:
* Every compatible interceptor whose traits match active runtime coordinates wraps the winning primary binding in deterministic specificity order (least-specific outer $\rightarrow$ most-specific inner).
* Example: Registering a `{ locale: 'de-DE' }` interceptor on `SubmitOrder` injects `SepaMandateFacet` across `Brand A`, `Brand B`, and `Brand C` with **zero flow duplication**.

### 3. Mandatory Client Synchronization Barriers (`syncBarrier`) on Non-UI `SETUP`
Non-UI bindings (`transport: 'api' | 'seed'`) should declare an explicit `syncBarrier(ctx, output)` hook (e.g., `page.goto('/checkout')`, `app.open_deep_link('myapp://checkout')`, or storage pre-seeding prior to initial navigation) establishing observational equivalence $\mathcal{S}_{\text{api}} \simeq_{\text{obs}} \mathcal{S}_{\text{ui}}$ before `TARGET` begins.

### 4. Bounded Spatial Discovery (`scrollPolicy`) Before Tier-2 Defect Classification
`SemanticSlotContract` incorporates an optional `scrollPolicy` (`{ direction, maxSwipes, containerRole }`). Mobile adapters (`Oxium`, `Appium`) must exhaust `scrollPolicy` before invoking Tier-2 drift recovery or emitting `PRODUCT_DEFECT_SUSPECTED`.

---

## Consequences

* **Positive:** Eliminates cross-cutting locale/compliance duplication, prevents client/server split-brain flakiness by contract, and makes `ADR-0002` anti-masking mathematically sound on virtualized mobile UIs.
* **Negative / Trade-off:** Keep interceptors coarse-grained and domain-meaningful (e.g., regulatory compliance or auth headers) rather than nesting dozens of micro-hooks.
