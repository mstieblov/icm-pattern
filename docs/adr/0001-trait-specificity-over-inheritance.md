# ADR-0001: CSS-Like $N$-Dimensional Trait Specificity Over OOP Inheritance

* **Status:** Accepted
* **Context:** Multi-brand, multi-jurisdiction, multi-viewport, and feature-flagged test automation suites

---

## Problem

In `POM`, supporting white-label or multi-brand variants leads to two anti-patterns:
1. **Deep class hierarchies** (`BrandBGermanyMobileCheckoutPage extends BrandBCheckoutPage extends BaseCheckoutPage`), which collapse when behavioral variations cut across orthogonal axes (for example, `SEPA KYC` applies to `locale: DE` across *both* `Brand B` and `Brand C`, regardless of desktop vs. mobile).
2. **Imperative branching** (`if (ctx.brand === 'B' && ctx.locale === 'DE')`), which scatters product configuration rules inside test helpers and page methods.

## Decision

`ICM` eliminates class inheritance for behavioral variance. Instead, every binding declares a **Trait Predicate**—a partial key-value map over an open runtime coordinate space $T$:

```ts
type RuntimeTraits = {
  brand: string;
  locale: string;
  viewport: 'desktop' | 'mobile' | 'tablet';
  tier?: 'guest' | 'member' | 'vip';
  flags?: ReadonlyArray<string>;
};
```

### Specificity Resolution Algorithm

Given active runtime coordinates $C$ and an Intent $I$ with allowed transports $M$:

1. **Compatibility Filter:** Discard any binding $B$ where any key $k \in \text{traits}(B)$ does not match $C[k]$ (or where required `flags` are absent in $C.\text{flags}$), or where $B.\text{transport} \notin M$.
2. **Specificity Score:** Compute a deterministic specificity tuple for each compatible binding:
   $$\text{Score}(B) = \big(|\text{matchedKeys}(B)|,\ \text{axisWeightSum}(B),\ \text{transportPriority}(B)\big)$$
   Standard axis precedence weights resolve equal-key-count ties deterministically:
   `flag (16) > brand (8) > locale (4) > tier (2) > viewport (1)`.
3. **Ambiguity Guard:** If two distinct bindings produce identical exact coordinates and transport for the same Intent, registry validation fails fast at boot time rather than guessing at runtime.

### Automatic Capability Discovery (Replacing Static Skip Tags)

If an Intent is marked `optionalByBrand` or carries capability requirements (e.g., `PayWithApplePay`), the test runner queries the `ICM` registry before test execution:
* If a compatible binding exists for active coordinates $C$ (and is not explicitly bound to `UnsupportedCapability`), the test runs.
* Otherwise, the test skips cleanly with an explicit capability reason—eliminating stale `@skip-brandC` tag maintenance.

## Consequences

* **Positive:** Adding a brand or regional compliance flow is purely additive (registering high-specificity bindings and shared stateless Facets). Zero existing files are modified (Open-Closed Principle).
* **Negative / Trade-off:** Discovering which binding will run for `{ brand: 'B', locale: 'DE' }` is resolved dynamically; tooling/CLI introspection (`icm explain SubmitOrder --brand=B --locale=DE`) should expose the winning binding clearly.
