# Oxium + `ICM` Example (Domain-Sliced Mobile Architecture)

Structured identically to [`examples/playwright/`](../playwright/README.md): one folder per domain, stateless `OxiumSlot` facets with `SpatialScrollPolicy`, `NetMock` seed setup + `open_deep_link()` sync barriers, and in-process 3-plane Causal Oracles.

```text
examples/oxium/
├── src/
│   ├── adapter/driver.py           # OxiumDriverHandle, OxiumSlot, NetMock causal collector
│   ├── domains/
│   │   ├── auth/register.py         # Authenticate Intent + NetMock seed + logout undo
│   │   ├── catalog/register.py      # AddToCart Intent + NetMock seed + deep-link syncBarrier
│   │   └── checkout/
│   │       ├── facet.py             # SubmitOrder Intent + OxiumCheckoutFacet (scrollPolicy)
│   │       └── register.py          # Android/iOS bindings + 3-plane order_confirmed_oracle
│   └── registry.py                  # Composition root
└── tests/
    └── test_oxium_icm.py            # Runnable zero-dependency suite
```
