# Research 01 — Formal Mathematical Model, Complexity Bounds, and Reliability Proofs

## Abstract

This paper establishes a formal computer-science foundation for the **Intent Contract Model (`ICM`)**, evaluating its asymptotic maintenance complexity, probabilistic reliability under imperfect UI drivers, state-equivalence soundness across transports, and game-theoretic safety bounds for agentic drift recovery. We also identify failure modes where naive implementation breaks down and derive formal invariants required to harden the pattern.

---

## 1. State-Transition Formalism

Let an application under test (AUT) operating under runtime environment coordinates $c \in \mathcal{C}$ be modeled as a labeled state-transition system:

$$\mathcal{M}(c) = (\mathcal{S}, \mathcal{I}, \mathcal{T}, \xrightarrow{}_c, \mathcal{O})$$

where:
* $\mathcal{S} = \mathcal{S}_{\text{server}} \times \mathcal{S}_{\text{client}} \times \mathcal{S}_{\text{surface}}$ is the composite state space (backend persistence, client memory/storage, and rendered UI/accessibility tree).
* $\mathcal{C} = \text{Brand} \times \text{Locale} \times \text{Platform} \times \text{Viewport} \times \mathcal{P}(\text{Flag})$ is the $N$-dimensional product coordinate hypercube.
* $\mathcal{I}$ is the finite set of typed **Intent Contracts**, where each $i \in \mathcal{I}$ specifies a partial transition signature $i : (\text{Pre}_i \subseteq \mathcal{S}) \times \text{In}_i \rightharpoonup (\text{Post}_i \subseteq \mathcal{S}) \times \text{Out}_i$.
* $\mathcal{T} = \{\texttt{seed}, \texttt{api}, \texttt{ui}\}$ is the ordered set of execution transports.
* $\mathcal{O}$ is the set of **Multi-Signal Oracles**, where an oracle $\omega \in \mathcal{O}$ is a predicate over observable surface state, causal protocol traces $\Pi$, and runtime fault telemetry $\Phi$:
  $$\omega : \text{Out}_i \times \mathcal{S}_{\text{surface}} \times \Pi \times \Phi \rightarrow \{\top, \bot\}$$

Unlike `POM`, which defines transitions as untyped functions over $\mathcal{S}_{\text{surface}} \rightarrow \mathcal{S}_{\text{surface}}$, `ICM` elevates transitions to $\mathcal{S}$ and treats $\mathcal{T}$ as an implementation strategy constrained by execution posture $p \in \{\texttt{SETUP}, \texttt{TARGET}\}$.

---

## 2. Trait Resolution as a Partial Order over Coordinate Predicates

Let a **Trait Predicate** $\pi$ be a partial assignment over coordinate axes $A = \{\texttt{flag}, \texttt{brand}, \texttt{locale}, \texttt{platform}, \texttt{tier}, \texttt{viewport}\}$.

For active runtime coordinate $c \in \mathcal{C}$:
1. **Satisfaction ($c \models \pi$):** $c$ satisfies $\pi$ iff $\forall a \in \text{dom}(\pi)$, $\pi(a)$ matches $c(a)$ (with subset inclusion $\pi(\texttt{flags}) \subseteq c(\texttt{flags})$).
2. **Strict Total Ranking on Compatible Bindings:** By assigning strictly super-increasing binary weights $w(a) = 2^{\text{rank}(a)}$ to each orthogonal coordinate axis (where every single axis weight exceeds the sum of all lower-priority axes: $w(a_m) > \sum_{j < m} w(a_j)$ when cardinality per axis is 1), any two distinct non-flag predicates $\pi_1 \neq \pi_2$ satisfied by the same runtime coordinate $c$ yield **provably unique** weight sums:
   $$W(\pi) = \sum_{a \in \text{dom}(\pi)} w(a)$$
   **Theorem 1 (Determinism & Order-Independence):** *Given registry boot-time rejection of duplicate $(\text{intent}, \text{transport}, \pi)$ tuples and distinct power-of-two weights per scalar axis, specificity resolution over compatible bindings is a strict total order independent of registration order.*

---

## 3. Asymptotic Maintenance Complexity: `POM` vs. `ICM`

Consider a product suite spanning $B$ brands, $L$ locales, $P$ platforms (Web, iOS, Android), and $F$ business journeys.

### `POM` Complexity
When UI selectors, widget mechanics, and step ordering are coupled inside screen classes:
* Strict class-per-variant inheritance produces $O(B \cdot L \cdot P \cdot F)$ specialized subclasses or conditional branches.
* Even when brands share 85% of domain logic, every cross-cutting UI or regional variation forces edits across existing class hierarchies, violating the Open-Closed Principle.

### `ICM` Complexity
Let $\Delta_B, \Delta_L, \Delta_P$ represent only the *divergent* behavioral transitions across brands, locales, and platforms respectively:
* **Test Specs & Intent Contracts:** $O(F)$ — completely invariant across $B, L, P$.
* **Trait Bindings & Facets:** $O(F + \Delta_B + \Delta_L + \Delta_P)$ — proportional strictly to genuine product entropy (Kolmogorov behavioral delta), never the Cartesian product $B \times L \times P$.

---

## 4. Probabilistic Reliability & Latency Math

Consider an end-to-end scenario requiring $k$ sequential domain transitions ($k - 1$ precondition steps and $1$ target verification step).

Let:
* $t_{\text{ui}}, t_{\text{api}}$ be mean execution latencies of UI vs. API/seed transitions ($t_{\text{ui}} \gg t_{\text{api}}$).
* $q_{\text{ui}}, q_{\text{api}}$ be the non-defect transient failure (flake) probabilities per step ($q_{\text{ui}} \gg q_{\text{api}} \approx 0$).

| Metric | Pure `POM` (All $k$ steps via UI) | `ICM` ($k-1$ `SETUP` via API/Seed + $1$ `TARGET` via UI) |
| :--- | :--- | :--- |
| **Expected Latency $E[T]$** | $k \cdot t_{\text{ui}}$ | $(k - 1) \cdot t_{\text{api}} + t_{\text{ui}}$ |
| **Non-Flake Survival $R$** | $(1 - q_{\text{ui}})^k$ | $(1 - q_{\text{api}})^{k-1}(1 - q_{\text{ui}}) \approx 1 - q_{\text{ui}}$ |

### Numerical Illustration ($k = 7$ steps)
* **Legacy Mobile (Appium W3C HTTP):** $t_{\text{ui}} \approx 3.5\text{ s/step}$, $q_{\text{ui}} = 0.02$ (2% transient flake/step).
  * `POM`: $E[T] = 24.5\text{ s}$, suite survival $R = (0.98)^7 = \mathbf{86.8\%}$ (**13.2% false-failure rate**).
  * `ICM`: $E[T] = 6 \times 0.05\text{ s} + 3.5\text{ s} = \mathbf{3.8\text{ s}}$ (**6.4x speedup**), survival $R \approx \mathbf{98.0\%}$ (**6.6x reduction in false failures**).
* **High-Speed Binary Mobile (Oxium) / Modern Web (Playwright):** $t_{\text{ui}} \approx 0.45\text{ s/step}$, $q_{\text{ui}} = 0.005$.
  * `POM`: $E[T] = 3.15\text{ s}$, $R = (0.995)^7 = 96.55\%$.
  * `ICM`: $E[T] = 6 \times 0.03\text{ s} + 0.45\text{ s} = \mathbf{0.63\text{ s}}$ (**5.0x speedup**), $R \approx \mathbf{99.5\%}$ (**7x reduction in suite noise**).

---

## 5. Critical Hardening Discovery: The Split-Brain State Hazard

Scientific scrutiny exposes a subtle soundness bug if multi-transport `SETUP` is implemented naively:

> **The Split-Brain Hazard:** Mutating $\mathcal{S}_{\text{server}}$ via an `api` binding does **not** automatically update $\mathcal{S}_{\text{client}}$ (e.g., an already-mounted React/Zustand SPA store, mobile SQLite/MMKV cache, or optimistic cart badge). If `icm.target()` immediately interacts with a stale mounted view, $\mathcal{S}_{\text{api}} \not\simeq_{\text{obs}} \mathcal{S}_{\text{ui}}$, producing false negatives.

### Formal Soundness Requirement (Transport Observational Equivalence)
A non-UI `SETUP` binding $B_{\text{fast}}$ is **sound** for Intent $i$ iff it concludes with a **Client Synchronization Barrier** $\beta$ such that, for every downstream `TARGET` Intent $j$:

$$\beta\big(B_{\text{fast}}(s, x)\big) \simeq_{\text{obs}(j)} B_{\text{ui}}(s, x)$$

Concretely, $\beta$ must enforce one of three deterministic hydration barriers:
1. **Pre-Mount Injection:** Complete all `SETUP` mutations and storage/cookie seeding *prior* to initial page navigation (`page.goto`) or mobile activity launch.
2. **Deep-Link / Route Re-Hydration:** Trigger an explicit route transition (`app.open_deep_link("myapp://checkout")` or `page.goto('/checkout')`) forcing client store fetch.
3. **Cache Invalidation Hook:** Dispatch a deterministic test-hook/event or pull-to-refresh barrier verified by a lightweight surface readiness check.

---

## 6. Agentic Safety & Token Economics Bounds

Let $D$ be the probability of a genuine P0 UI control defect (missing/disabled primary control) and $M$ be the probability that an autonomous recovery agent masks a defect when invoked.

* **Unconstrained Runtime Self-Healing:** $P(\text{Masked P0 Outage} \mid D) = M > 0$, while steady-state CI token cost scales as $\Theta(N_{\text{runs}} \cdot N_{\text{tests}} \cdot k \cdot \text{Tokens}_{\text{DOM}})$.
* **`ICM` Tiered JIT with `ADR-0002` Anti-Masking Invariants:**
  1. **Steady-State CI Cost:** $\mathbf{0}$ LLM tokens (100% deterministic Tier-1 execution).
  2. **Amortized Drift Cost:** Bounded by $O(|\Delta_{\text{UI refactors}}| \cdot \text{Tokens}_{\text{ARIA/Digest}})$ *once per refactor*, because Tier 3 promotes a deterministic `.icm.patch` back into git.
  3. **Zero-Masking Guarantee on Disabled/Missing Controls:** Because Tier-2 strictly forbids route substitution and requires an enabled element satisfying `slot.contract` inside the active accessibility/UI tree, $P(\text{Masked Missing/Disabled Control} \mid D, \text{posture}=\texttt{TARGET}) = 0$.

---

## 7. Known Boundaries: When `ICM` Is Overkill

Scientific honesty requires stating where `ICM` does **not** outperform `POM` or plain inline test scripts:
1. **Small, Single-Brand, Short-Lived Apps (`< 40` tests, `1` brand, `1` platform):** Upfront Intent + Registry typing adds indirection that has not yet amortized. Plain Playwright/Oxium component helpers suffice.
2. **Pure Visual Pixel-Diff / Creative Canvas Testing (WebGL / 3D Games):** Where neither accessibility contracts nor structured `FlatUiNode` / ARIA semantics exist, Semantic Slot contracts degrade to coordinate/ROI visual anchors.
