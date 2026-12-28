# `pytest` + `ICM` Reference Architecture (Omnichannel Mobile + Web)

Shows the full power of `ICM` in Python—designed to pair `pytest` with **Oxium** (Android/iOS), **Appium**, **Playwright-Python**, or **Selenium 4 BiDi**.

```text
examples/pytest/
├── conftest.py                       # Matrix Doctor on sessionstart + dynamic capability pruning
├── src/
│   ├── contracts.py                  # Pure Intent contracts (zero driver imports)
│   ├── registry.py                   # Composition root for domain slices
│   └── domains/
│       ├── setup_domains.py          # Fast API setup + deep-link syncBarrier + LIFO logout
│       └── checkout_domain.py        # Android/iOS/Web UI bindings + terms_v2 checkpoint + Backoffice
└── tests/
    └── test_example_end_to_end.py    # Runnable omnichannel test (Mobile buyer + Web admin)
```

## What This Example Demonstrates

* **Boot-time Matrix Doctor (`conftest.py`):** `pytest_sessionstart` runs `diagnose_matrix()` across `android`, `ios`, and `web` before booting simulators or browsers.
* **Dynamic Capability Pruning:** `pytest_collection_modifyitems` skips tests tagged `@pytest.mark.icm_requires(Intent)` when active `RuntimeTraits` have no binding (eliminating rotting `@skipif` decorators).
* **Omnichannel Dual-Runtime Choreography:** One test drives a mobile buyer (`Oxium`) and a web admin (`Playwright`) sharing the exact same typed `order_id`.
* **Zero-Dependency Verification:** Run directly with Python's built-in `unittest` (or `pytest`):

```sh
python3 -m unittest discover -s examples/pytest/tests -v
```
