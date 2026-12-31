# Playwright + `ICM` Reference Architecture (Domain-Sliced)

A production-scalable layout designed for large multi-team Playwright suites. Each domain squad owns an isolated vertical slice under `src/domains/` with zero shared binding files that cause merge conflicts.

```text
examples/playwright/
├── playwright.config.ts               # Matrix projects (desktop, mobile, flags) + globalSetup doctor
├── tests/
│   ├── catalog.spec.ts                # Zero selectors, zero Page classes
│   └── checkout.spec.ts               # Happy path + typed rejection (no try/catch)
└── src/
    ├── domains/                       # Self-contained vertical slices (1 folder per squad/domain)
    │   ├── auth/
    │   │   ├── auth.intents.ts        # Pure schemas (Authenticate, SignOut)
    │   │   ├── login.facet.ts         # Stateless UI facet + semantic slots
    │   │   └── index.ts               # API setup + cookie syncBarrier + LIFO logout + UI binding
    │   ├── catalog/
    │   │   ├── catalog.intents.ts     # SearchProduct, AddToCart
    │   │   ├── catalog.facet.ts
    │   │   └── index.ts               # Idempotent API setup + SPA syncBarrier + delete cleanup + UI
    │   └── checkout/
    │       ├── checkout.intents.ts    # SubmitOrder (DomainOutcome ok | rejected)
    │       ├── checkout.facet.ts      # Reads structured `data-error-code` (no i18n regex hacks)
    │       ├── checkout.oracle.ts     # 3-plane OrderConfirmedOracle + rejection Oracle
    │       └── index.ts               # UI binding + checkpoint('payment-compliance') + terms_v2 hook
    ├── platform/
    │   ├── driver.ts                  # Typed PlaywrightDriverHandle (carries baseURL)
    │   └── ambient.ts                 # page.addLocatorHandler() cookie/promo guards
    └── runtime/
        ├── registry.ts                # Thin composition root calling register*Domain()
        ├── global-setup.ts            # Runs diagnoseMatrix() BEFORE any browser launches
        ├── flow.fixture.ts             # Preserves evidence identity for Heal-Verify-Lock + forensics
        └── icm-mcp.server.ts          # Optional MCP tool manifest exporter (not used in CI)
```

## Key Production Details Demonstrated

* **Zero merge-conflict hubs:** Each domain exports one `register*Domain(registry)` function.
* **Boot-time Matrix Doctor (`global-setup.ts`):** Catches missing or dead UI bindings across all `playwright.config.ts` projects before launching browsers.
* **Cross-cutting checkpoint interceptor (`checkout/index.ts`):** Injects `terms-v2-consent-checkbox` at `ctx.checkpoint('payment-compliance')` when the `terms_v2` flag is active—without duplicating `checkout:ui-web`.
* **Heal-Verify-Lock identity preserved (`flow.fixture.ts`):** Uses `session.attachEvidenceSignals(...)` instead of `{ ...result }`, so tentative `.icm.patch` promotions stay linked to the verified Oracle.
* **Cross-worker Tier-2 note:** `HealVerifyLockCoordinator` deduplicates within one Node worker process; across multi-process Playwright workers (`--workers=16`), back the coordinator key with a shared lockfile/SQLite/Redis cache.
* **Optional MCP:** Run `node examples/playwright/src/runtime/icm-mcp.server.ts` to print the projected MCP tool catalog (JSON Schema) for AI coding agents. CI never needs MCP.
