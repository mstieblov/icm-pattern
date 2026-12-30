# 08 — Graduation & Adoption Levels (`L1` → `L4`)

`ICM` is intentionally modular. Teams do **not** need to adopt every ADR on Day 1—turn on each layer only when your suite hits the problem it solves.

| Level | When to Adopt | What You Turn On | What You Can Skip |
| :--- | :--- | :--- | :--- |
| **Level 1 — Core Discipline** | Growing UI suite where setup is slow and failures hide behind timeouts | `SETUP` vs. `TARGET` posture, typed `ok \| rejected` outcomes (`targetExpectRejection`), 3-plane Causal Oracles | Trait matrix, interceptors, `diagnoseMatrix`, AI healing |
| **Level 2 — Composition & Safety** | Duplication across flows/variants hurts, or parallel shards leak state | `Intent` / stateless `Facet` / `Binding` split, subset-dominance + `AmbiguityError`, typed non-mutating checkpoints, `syncBarrier`, `StateLedger` (`TAINTED`), pre-boundary `registerCleanup` (LIFO), Fast-Setup Blind Spot check | AI drift resolution, MCP projection |
| **Level 3 — Matrix & CI Gates** | Multiple platforms/viewports/flags or multiple teams implementing `ICM` | `diagnoseMatrix` boot-time gate, `conformance/` fixture validation, GraphQL `200`-with-`errors[]` classifiers, mobile `scrollPolicy`, Zero-I/O Flight Recorder | AI drift resolution |
| **Level 4 — Guarded Agentic Recovery** | High locator churn and Level 1–3 Oracles are already trusted | Tier-2 compact ARIA / `FlatUiNode` drift resolver, run-scoped dedup cache, zero-code declarative patch AST allowlist, Heal-Verify-Lock (causal delta + PR-only review), optional MCP projection | — |

## Exit / Non-Negotiable Rules

* **Stay at `L0` (plain tests or `POM`)** when a suite is small (`< 40` tests), single-surface, and screen-mapped.
* **Never enable `L4` (AI healing) before `L1`–`L3` Oracles are strong.** Anti-masking (`dead/missing TARGET control -> FAIL`) and PR-only `.icm.patch` review are non-negotiable whenever Tier 2/3 is turned on.
* **Always honor `ADR-0008`** when moving into `L2+` so custom implementations in different languages stay consistent without needing a shared package dependency.
