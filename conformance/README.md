# `ICM` Conformance Spec (`schemaVersion: 1`)

Because `ICM` is an architectural pattern you implement in your own codebase—not an installed package—different language implementations (TypeScript, Python, Kotlin, Rust) can quietly drift on edge cases.

[`icm-conformance.v1.json`](icm-conformance.v1.json) is a language-agnostic JSON fixture defining expected behavior for:

* **Trait resolution & `AmbiguityError`** (subset dominance, incomparable overlaps, transport isolation)
* **Checkpoint interceptors** (canonical order, unknown-checkpoint rejection, payload immutability)
* **Protocol classification** (REST, GraphQL `HTTP 200` with `errors[]`, partial success, empty `errors: []`, non-JSON, analytics noise)
* **State integrity & cleanup** (pre-boundary `registerCleanup` on partial failure, `TAINTED` ledger vs. clean expected rejections)
* **Declarative patch AST security** (allowlisted strategies, prompt-injection & control-character rejection)
* **Heal-Verify-Lock** (causal-delta requirement & PR-proposal-only delivery)

## Executable Runners

Zero external dependencies required:

```sh
# TypeScript (Node.js 22.6+)
node --test conformance/runners/typescript/run_conformance.test.ts

# Python (3.10+)
python3 -m unittest discover -s conformance/runners/python -v
```
