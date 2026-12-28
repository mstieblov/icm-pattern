# ADR-0007: Multiplexed Protocol Classifiers, Named Checkpoints, Static Matrix Doctor, and MCP Projection

* **Status:** Accepted (Hardens ADR-0003 & ADR-0004)
* **Context:** Hardening Causal Envelopes for GraphQL/multiplexed protocols, mid-wizard trait injection, boot-time coverage guarantees, zero-I/O forensics, and native AI agent tool projection

---

## Decisions

### 1. Multiplexed Protocol Classifiers (Beyond Raw HTTP Status)
Modern frontends multiplex mutations over single endpoints (`POST /graphql`, JSON-RPC, gRPC-Web) that return `HTTP 200 OK` even on business or schema failures.

`ICM` hardens the Causal Envelope with **Protocol Classifiers**:
* **Noise Filtering:** Requests matching configured telemetry/analytics denylists (`/analytics`, `/sentry`, `/rum`, `OPTIONS` preflights) are excluded at capture time.
* **Semantic Fault Extraction:** Every captured record computes `semanticOk: boolean` and `errorCode?: string`:
  * Standard REST: `status >= 200 && status < 400`
  * GraphQL (`operationName` extracted from request JSON): `status === 200` **and** absence of non-empty top-level `body.errors[]`. If `body.errors` exists, `semanticOk = false` and `errorCode` extracts `errors[0].extensions?.code ?? errors[0].message`.
* **Quiescence-Aligned Sealing:** Envelope sealing waits for in-flight first-party mutations initiated during the Intent window to settle (up to a bounded timeout) so late responses are never truncated.

### 2. Named Mid-Flow Checkpoints & Failure Attribution (`ctx.checkpoint`)
Crude `before`/`after` interceptors cannot inject regional steps *inside* a multi-step flow (e.g., Step 1 Address $\rightarrow$ *Germany SEPA KYC* $\rightarrow$ Step 3 Review).
* Primary bindings expose explicit yield points: `await ctx.checkpoint('payment-compliance')`.
* Trait Interceptors bind either to lifecycle edges (`before` / `after`) or to named checkpoints (`onCheckpoint: 'payment-compliance'`).
* Any exception thrown inside an interceptor wraps into `IcmAttributionError` recording exact provenance (`source: 'interceptor'`, `interceptorId`, `checkpoint`, `matchedTraits`) so debugging never blames the base brand flow for a regional interceptor failure.

### 3. Static Matrix Completeness Doctor (`diagnoseMatrix`)
Before launching browsers or mobile devices in CI, `diagnoseMatrix(registry, matrixCells, requiredIntents)` statically evaluates every `(RuntimeTraits, IntentContract)` pair:
* Reports **Missing Coverage Gaps** (no compatible `TARGET` binding).
* Reports **Shadowed / Dead Bindings** (bindings unreachable under any configured matrix cell).

### 4. Zero-I/O Causal Flight Recorder & Native MCP Tool Projection
* **Zero-I/O Flight Recorder:** An in-RAM per-test ring buffer logs state-ledger transitions, winning specificity scores, executed checkpoints, causal protocol classifications, and console faults. `0` bytes are written to disk when tests pass; a structured `ForensicsBundle` exports immediately on failure.
* **MCP Projection (`projectIntentsToMcpTools`):** Projects registered `IntentContract` definitions directly into Model Context Protocol (MCP) JSON-Schema tool descriptors (`icm_setup_<intent>`, `icm_target_<intent>`), compressing multi-screen AI agent workflows into deterministic domain tool calls.
