# ADR-0003: Causal Envelopes and Multi-Signal Domain Oracles

* **Status:** Accepted
* **Context:** Eliminating opaque DOM timeout failures and shallow/hallucinated AI assertions

---

## Problem

In `POM`, assertions either inspect raw DOM text inside test scripts or hide inside imperative `page.verifySuccess()` helpers:
* When an asynchronous checkout fails, tests wait 30 seconds for a receipt selector and report a generic DOM timeout, burying the actual `HTTP 422` or uncaught client exception.
* AI-generated tests built on `POM` routinely emit weak assertions (`expect(url).toContain('/checkout')`) that pass even when backend persistence failed.

## Decision

Every `flow.target(Intent, input)` execution automatically wraps the binding inside a **Causal Envelope** and outputs a structured `TransitionEvidence<TOutput>` record consumed by standalone **Domain Oracles**.

### The Causal Envelope

Before invoking the winning binding for `Intent`:
1. The runtime marks a causal start timestamp and attaches scoped listeners to:
   * **Protocol Plane:** Outbound HTTP/GraphQL mutations matching the Intent's protocol filter (or all mutating `POST/PUT/PATCH/DELETE` requests to first-party origins), capturing status, headers, trace IDs (`traceparent` / `x-request-id`), and parsed JSON bodies.
   * **Telemetry Plane:** Uncaught `pageerror` exceptions and `console.error` faults emitted during the window.
2. Upon binding completion (or failure), the envelope seals and attaches all captured protocol and telemetry records to the result—or enriches thrown errors immediately with any `4xx/5xx` causal response and backend trace ID.

### Multi-Signal Domain Oracles

An `Oracle<TOutput>` verifies domain truth across all three planes simultaneously:

```ts
OrderConfirmedOracle:
  1. Surface Plane   -> Receipt reference visible & accessible status announced
  2. Protocol Plane  -> Causal POST /api/*/orders returned 201 & orderId === surface.orderId
  3. Telemetry Plane -> Zero uncaught JS exceptions during checkout submission
```

## Consequences

* **Positive:** Failures pinpoint exact root causes in milliseconds (`"SubmitOrder failed: POST /v2/orders -> 422 TAX_INVALID [trace=9f3a...]"`). Both human engineers and AI agents reuse authoritative business Oracles instead of writing fragile ad-hoc assertions.
* **Negative / Trade-off:** Mocked or offline UI component tests must allow Oracles to configure protocol expectations as optional when running against stubbed frontends.
