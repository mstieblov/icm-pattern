# Selenium 4 + `ICM` Example

Shows how `ICM` modernizes Selenium 4 suites without rewriting them onto another tool:

- Replaces stateful `PageFactory` / `@FindBy` classes with lazy `SeleniumSlot` Facets.
- Uses HTTP `setup()` + `add_cookie` / route `syncBarrier` to avoid slow UI setup steps.
- Uses **WebDriver BiDi** (`network.responseCompleted` + `log.entryAdded`) for 3-plane Causal Oracles, degrading cleanly to surface-only verification on legacy W3C-only grids.

```text
examples/selenium/
├── src/selenium_icm.py           # Lazy SeleniumSlot facets, BiDi envelope, domain bindings
└── tests/test_selenium_icm.py    # Runnable zero-dependency verification suite
```

## Run

```sh
python3 -m unittest discover -s examples/selenium/tests -v
```
