# Playwright + `ICM` Example Layout

This directory shows how a real Playwright TypeScript project is structured under the **Intent Contract Model (`ICM`)**—without monolithic `Page` classes, scattered selectors, or flaky UI-only setup steps.

> **Note:** Files here are reference blueprints that import core contracts from `../../reference/ts/` so the root repository stays zero-dependency.

---

## Directory Structure

```text
examples/playwright/
├── playwright.config.ts              # Matrix projects pass icmTraits (desktop/mobile, flags, etc.)
├── tests/
│   ├── catalog.spec.ts               # Search + add-to-cart UI flow (zero selectors)
│   └── checkout.spec.ts              # Happy path + typed expired-card rejection (no try/catch)
└── src/
    ├── intents/                      # [I] Pure domain schemas (zero Playwright/DOM imports)
    │   ├── auth.intents.ts           # Authenticate, SignOut
    │   ├── catalog.intents.ts        # SearchProduct, AddToCart
    │   └── checkout.intents.ts       # SubmitOrder (DomainOutcome ok | rejected)
    ├── bindings/                     # [C] Context-resolved adapters
    │   ├── facets/                   # Stateless UI micro-units + Semantic Slot contracts
    │   │   ├── login.facet.ts
    │   │   ├── catalog.facet.ts
    │   │   └── checkout.facet.ts
    │   ├── api/
    │   │   └── setup.bindings.ts     # Fast API shortcuts + syncBarrier + LIFO compensate()
    │   ├── ambient/
    │   │   └── overlays.ts           # page.addLocatorHandler() cookie/promo guards
    │   └── ui.bindings.ts            # Wires facets to Intents + named mid-flow checkpoints
    ├── oracles/                      # [O] Reusable 3-plane verifiers (UI + REST/GraphQL + console)
    │   └── checkout.oracle.ts        # OrderConfirmedOracle, createOrderRejectedOracle
    └── runtime/                      # [R] Test-runner glue
        ├── registry.ts               # Composes all bindings into one IcmRegistry
        └── icm.fixture.ts            # Playwright test.extend fixture + causal envelope + forensics
```

---

## Where Each Concern Lives

| Question | Folder |
| :--- | :--- |
| "What business action exists and what state does it require?" | `src/intents/` |
| "Which Playwright locators live in this widget/section?" | `src/bindings/facets/` |
| "How do we set up state fast without clicking through 5 screens?" | `src/bindings/api/` |
| "How do we auto-dismiss cookie banners or promo modals?" | `src/bindings/ambient/` |
| "How do we prove the action actually succeeded across UI + network + errors?" | `src/oracles/` |
| "How does Playwright wire traits, causal capture, and teardown?" | `src/runtime/icm.fixture.ts` |

---

## Do You Need MCP? Where Do You Register It?

**No — CI and normal Playwright tests do not need MCP at all.** Everything runs deterministically in-process with zero LLM calls and zero MCP server overhead.

MCP is **optional** and only used when you want an AI coding agent (Claude Code, Cursor, Antigravity, VS Code) to call your `Intent` catalog as high-level tools instead of low-level clicks.

If you add MCP:
1. **In your repo (code):** Add a thin stdio entrypoint at `src/runtime/icm-mcp.server.ts` (outside `tests/` and `src/intents/`) that imports `allIntents` from `src/runtime/registry.ts` and calls `projectIntentsToMcpTools(allIntents)`.
2. **In your AI client (config):** Register it in `.mcp.json` (Claude Code), `.cursor/mcp.json` (Cursor), `.vscode/mcp.json` (VS Code), or Antigravity's MCP settings — **never** inside `playwright.config.ts` or test files:

```json
{
  "mcpServers": {
    "icm": {
      "command": "node",
      "args": ["src/runtime/icm-mcp.server.ts"]
    }
  }
}
```
