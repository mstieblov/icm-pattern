# Oxium + `ICM` Example (Native Android & iOS)

Shows how `ICM` pairs with **Oxium** (`oxium-py` / Rust binary IPC + embedded `NetMock` HTTPS/WS proxy):

- **`SETUP` via `NetMock` stubs + `open_deep_link()` `syncBarrier`** instead of driving onboarding and cart screens.
- **`SpatialScrollPolicy`** on `OxiumSlot` to handle virtualized mobile lists (`LazyColumn`, `RecyclerView`, SwiftUI `List`, `FlashList`) safely before Tier-2 checks.
- **3-plane Causal Oracles on mobile** using Oxium's in-process `NetMock` proxy (no external MITM cert tooling needed).

```text
examples/oxium/
├── src/oxium_icm.py          # OxiumSlot facets, NetMock seed bindings, causal collector
└── tests/test_oxium_icm.py   # Runnable zero-dependency verification suite
```

## Run

```sh
python3 -m unittest discover -s examples/oxium/tests -v
```
