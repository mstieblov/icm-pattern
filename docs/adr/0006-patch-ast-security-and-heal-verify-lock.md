# ADR-0006: Declarative Patch AST Security, Run-Scoped Deduplication, and Heal-Verify-Lock

* **Status:** Accepted (Hardens ADR-0002)
* **Context:** Securing Tier-2/Tier-3 agentic drift recovery against DOM prompt-injection RCE, parallel worker LLM storms, and false patch emission

---

## Problems

1. **Prompt-Injection Code Execution Risk:** If Tier-3 `.icm.patch` emits raw TypeScript or Python source strings synthesized by an LLM reading live DOM/accessibility text, untrusted staging content (e.g., user-generated product titles containing prompt injection payloads) could inject arbitrary executable code into developer PR diffs.
2. **Parallel Worker Thundering Herd:** When a shared CTA (`checkout-submit-btn`) is renamed, 50 concurrent CI tests hit the miss simultaneously and launch 50 redundant LLM requests for the identical `(facet, slot, UI state)`.
3. **Unverified Patch Emission:** Emitting a `.icm.patch` immediately when an agent clicks *some* button—before confirming that the downstream **Causal Oracle** actually succeeded—risks persisting bogus selector bindings.

---

## Decisions

### 1. Zero-Code Declarative Locator AST (`LocatorDescriptor`)
Tier-2 resolvers and Tier-3 `.icm.patch` files **never** emit executable TypeScript, JavaScript, Python, or `eval`-able expressions. Patches serialize a strict, schema-validated JSON AST limited to allowlisted locator strategies:

```json
{
  "schemaVersion": 1,
  "facet": "PaymentSubmitFacet",
  "slot": "payButton",
  "traits": { "brand": "brand-b", "platform": "web" },
  "locator": {
    "strategy": "role",
    "value": "button",
    "name": "Complete Purchase",
    "exact": true
  }
}
```

Allowlisted strategies: `'testId' | 'role' | 'label' | 'id'`. CSS/XPath with script/event expressions or control characters are rejected by schema validation prior to execution or serialization.

### 2. Run-Scoped Deduplication Cache Keyed by Structural Digest
Tier-2 resolution requests are memoized across workers using the composite key:

$$\text{CacheKey} = (\text{facetName},\ \text{slotName},\ \text{XXH3}(\text{structuralSnapshot}))$$

* Concurrent misses on the same key coalesce onto a single in-flight resolution promise/lock, reducing $N$ parallel worker misses to **1** Tier-2 invocation.

### 3. Transactional "Heal-Verify-Lock" Protocol
A Tier-2 recovery is treated as an **uncommitted transaction**:
1. **Heal & Uniqueness Gate:** Candidate `LocatorDescriptor` must match **cardinality `=== 1`** in the current viewport/tree and satisfy `slot.contract` (`mustBeEnabled`, `role`).
2. **Stage Tentative Patch:** The patch is held in memory inside the active test transaction—*not* written to disk yet.
3. **Verify via Causal Oracle:** Execution continues through `flow.verify(DomainOracle, evidence)`.
4. **Lock or Rollback:**
   * If `DomainOracle` **passes**, the tentative patch is promoted and written to `.icm.patch`.
   * If `DomainOracle` **fails**, the tentative patch is **rolled back and discarded**, preventing false healing from polluting git diffs.
