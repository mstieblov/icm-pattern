# 03 — Playwright UI Integration Blueprint

## Overview

Playwright provides low-level primitives—worker/test fixtures, `APIRequestContext`, `storageState`, `page.addLocatorHandler()`, `ariaSnapshot()`, and network/error event hooks—that `POM` leaves fragmented. `ICM` unifies them into a single deterministic-first execution pipeline.

---

## 1. Mapping `ICM` Primitives to Playwright

| `ICM` Layer | Playwright Primitive | Role in Lifecycle |
| :--- | :--- | :--- |
| **Runtime Coordinates** | `playwright.config.ts` `projects[].use` | Injects `{ brand, locale, viewport, tier, flags }` per matrix project |
| **`icm` Fixture** | `test.extend<{ icm: IcmRuntime }>()` | Instantiates scoped trait resolver, ambient guards, and causal envelope |
| **`SETUP` Shortcuts** | `request` (`APIRequestContext`) + `context.addCookies()` | Hydrates auth, carts, and entities in milliseconds without UI navigation |
| **UI Facets & Slots** | `Locator` + `locator.ariaSnapshot()` | Runs Tier-1 native locators; falls back to YAML ARIA snapshot on drift |
| **Ambient Interrupts** | `page.addLocatorHandler(locator, fn)` | Auto-clears brand/locale cookie walls, geo-gates, and promo overlays |
| **Causal Envelope** | `page.on('response')` + `page.on('pageerror')` | Captures mutating API calls and JS faults triggered during `flow.target()` |
| **Domain Oracles** | Web-first `expect(locator)` + `TransitionEvidence` | Asserts UI state, causal HTTP responses, and clean console telemetry together |

---

## 2. Execution Sequence in Playwright

```mermaid
sequenceDiagram
    participant Spec as Test Spec
    participant ICM as icm Fixture
    participant API as Playwright APIRequestContext
    participant Page as Playwright Page / Facets
    participant T2 as Tier-2 ARIA Resolver
    participant Ora as Domain Oracle

    Spec->>ICM: flow.setup(PopulateCart, input)
    ICM->>API: Wins transport=api -> POST /cart + seed storage
    API-->>Spec: Typed CartReceipt (38ms, 0 UI clicks)

    Spec->>ICM: flow.target(SubmitOrder, input)
    ICM->>Page: Register matching Ambient addLocatorHandlers
    ICM->>Page: Open Causal Envelope (response + pageerror listeners)
    ICM->>Page: Execute winning [brand, locale] UI Binding & Facets
    alt Tier-1 Locator Misses
        Page->>T2: Capture body.ariaSnapshot() + Slot Contract
        T2-->>Page: Fail if control missing/disabled (Bug); else re-bind & emit .icm.patch
    end
    Page-->>ICM: Seal Causal Envelope -> TransitionEvidence
    ICM-->>Spec: Typed Evidence<OrderReceipt>

    Spec->>ICM: flow.verify(OrderConfirmedOracle, evidence)
    ICM->>Ora: Assert DOM expects + causal 201 response + 0 pageerrors
```

---

## 3. Multi-Brand Matrix Configuration (`playwright.config.ts`)

Instead of duplicating test directories per brand, Playwright `projects` declare runtime trait coordinates:

```ts
export default defineConfig({
  projects: [
    {
      name: 'brand-a-us-desktop',
      use: {
        baseURL: 'https://shop.brand-a.example',
        icmTraits: { brand: 'brand-a', locale: 'en-US', viewport: 'desktop' },
      },
    },
    {
      name: 'brand-b-de-mobile',
      use: {
        ...devices['iPhone 15'],
        baseURL: 'https://shop.brand-b.de',
        icmTraits: { brand: 'brand-b', locale: 'de-DE', viewport: 'mobile' },
      },
    },
  ],
});
```

---

## 4. Stateless Facets and Semantic Slots

Facets never extend a `BasePage` or store mutable test state. Each interactive element is declared through `slot()`, combining a zero-overhead Playwright `Locator` factory with an explicit `SemanticContract`:

```ts
export const SepaMandateFacet = defineFacet({
  name: 'SepaMandateFacet',
  slots: {
    ibanInput: slot({
      locate: (page) => page.getByLabel('IBAN'),
      contract: { role: 'textbox', intent: 'Customer SEPA IBAN account field', mustBeEnabled: true },
    }),
    mandateCheckbox: slot({
      locate: (page) => page.getByTestId('sepa-mandate-consent'),
      contract: { role: 'checkbox', intent: 'Mandatory SEPA direct debit authorization', mustBeEnabled: true },
    }),
  },
  async authorize(ui, iban: string) {
    await ui.ibanInput.fill(iban);
    await ui.mandateCheckbox.check();
  },
});
```

Why `ariaSnapshot()` makes Tier 2 practical:
* Raw HTML snapshots on modern e-commerce pages often exceed 1.5 MB of noisy utility classes.
* Playwright's `page.locator('body').ariaSnapshot()` yields a deterministic ~2 KB YAML accessibility hierarchy containing exact ARIA roles, accessible names, and `disabled` states—allowing Tier-2 contract validation in a single compact pass while enforcing `ADR-0002` anti-masking rules.
