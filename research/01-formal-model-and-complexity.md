# Research 01 — Formal Model, Complexity Bounds, and Reliability Analysis

> **Status & Evidence Classification:** This document explicitly distinguishes three claim types:
> * **[Proven]** — Mathematical properties derived directly from the formal definitions.
> * **[Tested]** — Behavioral properties verified by executable conformance fixtures (`conformance/`).
> * **[Modeled]** — Analytical estimates and engineering hypotheses pending empirical benchmarks.

Normative implementation rules live in [`spec/ICM-SPECIFICATION.md`](../spec/ICM-SPECIFICATION.md).

---

## 1. State-Transition Formalism

Let an application under test (AUT) operating under runtime coordinates $c \in \mathcal{C}$ be modeled as a labeled state-transition system:

$$\mathcal{M}(c) = (\mathcal{S}, \mathcal{I}, \mathcal{T}, \xrightarrow{}_c, \mathcal{O})$$

where:
* $\mathcal{S} = \mathcal{S}_{\text{server}} \times \mathcal{S}_{\text{client}} \times \mathcal{S}_{\text{surface}}$ is the composite state space (backend persistence, client memory/storage, and rendered UI/accessibility tree).
* $\mathcal{C} = \text{Brand} \times \text{Locale} \times \text{Platform} \times \text{Viewport} \times \text{Tier} \times \mathcal{P}(\text{Flag})$ is the runtime coordinate space (all axes optional on single-product suites).
* $\mathcal{I}$ is the finite set of typed **Intent Contracts**, where each $i \in \mathcal{I}$ specifies $i : (\text{Pre}_i \subseteq \mathcal{S}) \times \text{In}_i \rightharpoonup (\text{Post}_i \subseteq \mathcal{S}) \times \text{Out}_i$ (with `Out_i` supporting discriminated `ok | rejected` outcomes).
* $\mathcal{T} = \{\texttt{seed}, \texttt{api}, \texttt{ui}\}$ is the ordered set of execution transports.
* $\mathcal{O}$ is the set of **Multi-Signal Oracles**, where $\omega : \text{Out}_i \times \mathcal{S}_{\text{surface}} \times \Pi \times \Phi \rightarrow \{\top, \bot\}$ evaluates surface state, causal protocol traces $\Pi$, and runtime fault telemetry $\Phi$.

Execution terminates in one of five explicit states: `SUCCEEDED`, `REJECTED` (expected domain rejection), `FAILED`, `ABORTED`, or `INDETERMINATE` (response lost after dispatch; side-effect outcome unknown).

---

## 2. Binding Resolution as a Subset-Dominance Partial Order

Let a **Trait Predicate** $\pi$ be a partial assignment over optional coordinate axes.

1. **Satisfaction ($c \models \pi$):** $c$ satisfies $\pi$ iff every scalar constraint in $\pi$ matches $c$, and $\pi.\text{flags} \subseteq c.\text{flags}$.
2. **Strict Subset Dominance ($\pi_A \succ \pi_B$):** Predicate $\pi_A$ strictly dominates $\pi_B$ iff every scalar constraint in $\pi_B$ appears in $\pi_A$ with equal value, $\pi_B.\text{flags} \subseteq \pi_A.\text{flags}$, and $\pi_A$ contains at least one additional constraint.
3. **Maximal Uniqueness (`ADR-0008`):** Within `(intent, cell, allowedTransports)`, let $M$ be the set of maximal compatible primary bindings under $\succ$:
   * $|M| = 1$: the unique element is selected deterministically.
   * $|M| = 0$: `MISSING_BINDING`.
   * $|M| > 1$: incomparable overlapping overrides → **`AMBIGUOUS_BINDING`** (design-time error; never silently broken by arbitrary scalar weights).

* **[Proven — Order Independence]:** Because strict subset dominance $\succ$ is a strict partial order defined solely on predicate structure, the unique maximal element (when $|M| = 1$) and the ambiguity error (when $|M| > 1$) are strictly independent of registration order.
* **[Tested — `conformance/icm-conformance.v1.json`]:** Verified by `tr-01` through `tr-04` across independent runners.

---

## 3. Asymptotic Maintenance Complexity **[Modeled]**

Consider a suite spanning $B$ brands, $L$ locales, $P$ platforms, and $F$ business journeys:
* **1D inheritance (`POM`):** Without composition, cross-cutting variations can grow toward $O(B \cdot L \cdot P \cdot F)$ specialized subclasses or conditional branches.
* **Composition (`ICM`):** Test specs and Intent contracts scale as $O(F)$. Bindings and facets scale as $O(F + \Delta_B + \Delta_L + \Delta_P)$, proportional to actual behavioral delta rather than the Cartesian product.

---

## 4. Analytical Reliability & Latency Model **[Modeled — Not Measured Benchmarks]**

For a scenario with $k$ sequential transitions ($k - 1$ precondition steps and $1$ target verification step), mean step latencies $t_{\text{ui}} \gg t_{\text{api}}$, and non-defect transient failure rates $q_{\text{ui}} \gg q_{\text{api}} \approx 0$:

| Metric | All-$k$-Steps via UI | `ICM` ($k-1$ `SETUP` via API/Seed + $1$ `TARGET` via UI) |
| :--- | :--- | :--- |
| **Expected Latency $E[T]$** | $k \cdot t_{\text{ui}}$ | $(k - 1) \cdot t_{\text{api}} + t_{\text{ui}}$ |
| **Non-Flake Survival $R$** | $(1 - q_{\text{ui}})^k$ | $(1 - q_{\text{api}})^{k-1}(1 - q_{\text{ui}}) \approx 1 - q_{\text{ui}}$ |

### Illustrative Example ($k = 7$ steps, assumed parameters)
* **Slow W3C Mobile ($t_{\text{ui}} = 3.5\text{ s}, q_{\text{ui}} = 0.02, t_{\text{api}} = 0.05\text{ s}$):** `24.5s` / `86.8%` survival vs. `3.8s` / `~98%` survival.
* **Fast Binary Mobile / Web ($t_{\text{ui}} = 0.45\text{ s}, q_{\text{ui}} = 0.005, t_{\text{api}} = 0.03\text{ s}$):** `3.15s` / `96.6%` survival vs. `0.63s` / `~99.5%` survival.

---

## 5. Soundness Condition: The Split-Brain State Hazard

Mutating $\mathcal{S}_{\text{server}}$ via an `api` binding does **not** automatically update $\mathcal{S}_{\text{client}}$ (e.g., an already-mounted SPA store or mobile memory cache). A non-UI `SETUP` binding $B_{\text{fast}}$ is observationally sound for downstream `TARGET` Intent $j$ iff it concludes with a synchronization barrier $\beta$ such that:

$$\beta\big(B_{\text{fast}}(s, x)\big) \simeq_{\text{obs}(j)} B_{\text{ui}}(s, x)$$

Common barriers: pre-mount cookie/storage seeding, explicit route navigation / deep-linking (`open_deep_link`), or deterministic cache invalidation.

---

## 6. Agentic Recovery Bounds **[Conditional Guarantee]**

Under Tiered JIT execution (`spec/ICM-SPECIFICATION.md`, Section 7):
* **Steady-state CI cost **[Proven by design]**:** Tier 1 executes zero LLM calls.
* **Conditional anti-masking bound:** Preventing a missing or disabled `TARGET` control from being masked holds **conditionally** on (1) UI/accessibility snapshot fidelity, (2) accurate `slot.contract` classification, (3) strict enforcement of the Recovery Permission Model (forbidding route substitution and Oracle/Intent edits), and (4) Oracle strength verifying a causal delta. It is **not** an unconditional guarantee against every class of product defect (e.g., visual overlap or broken aesthetics not represented in accessibility trees).

---

## 7. Benchmark Methodology (For Empirical Validation)

To replace analytical estimates above with reproducible data, compare `POM`, `Screenplay`, and `ICM` executing identical workflows against the same target application:

| Metric | Measurement |
| :--- | :--- |
| **Execution latency** | Median, p95, p99 end-to-end duration |
| **Flakiness** | False failures per 1,000 runs |
| **Maintenance cost** | Engineering time per intentional UI refactor |
| **Recovery accuracy** | Valid drift recoveries vs. false recoveries |
| **Isolation** | Cross-session / parallel-shard contamination rate |
| **Setup integrity** | Partial mutation leaks after injected failures |
| **Diagnostic speed** | Mean time to identify root cause (MTTD) |

---

## 8. Known Boundaries

1. **Small, single-surface apps (`< 40` tests):** Plain fixtures or simple `POM` classes carry lower upfront complexity.
2. **Non-semantic visual canvases (WebGL, 3D games):** Accessibility/`FlatUiNode` slot contracts do not apply directly.
