# Robot Framework + `ICM` Example (Domain-Sliced)

`IcmRobotLibrary.py` is a thin ~45-line keyword bridge only—zero business logic, selectors, or domain definitions live inside the library file. All intents, bindings, and oracles live under `src/domains/` matching [`examples/playwright/`](../playwright/README.md).

```text
examples/robot/
├── libraries/
│   └── IcmRobotLibrary.py           # Thin Robot keyword bridge only
├── src/
│   ├── domains/
│   │   ├── auth/register.py         # Authenticate Intent + setup + logout undo
│   │   ├── catalog/register.py      # AddToCart Intent + setup + syncBarrier
│   │   └── checkout/register.py     # SubmitOrder Intent + UI binding + Oracles
│   └── registry.py                  # Composition root + oracle resolver
└── tests/
    ├── checkout.robot               # Clean Robot spec
    └── test_robot_library.py        # Runnable zero-dependency suite
```
