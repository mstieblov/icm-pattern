# Selenium 4 + `ICM` Example (Domain-Sliced WebDriver BiDi)

Structured identically to [`examples/playwright/`](../playwright/README.md): one folder per domain, lazy `SeleniumSlot` facets replacing `PageFactory`/`@FindBy`, HTTP setup + cookie/route `syncBarrier`, and a `BiDiCausalEnvelope` (with W3C fallback).

```text
examples/selenium/
├── src/
│   ├── adapter/driver.py            # SeleniumSlot + BiDiCausalEnvelope
│   ├── domains/
│   │   ├── auth/register.py         # Authenticate Intent + HTTP/cookie syncBarrier
│   │   ├── catalog/register.py      # AddToCart Intent + HTTP/route syncBarrier
│   │   └── checkout/
│   │       ├── facet.py             # SubmitOrder Intent + lazy CheckoutFacet
│   │       └── register.py          # UI binding + 3-plane order_confirmed_oracle
│   └── registry.py                  # Composition root
└── tests/
    └── test_selenium_icm.py         # Runnable zero-dependency suite
```
