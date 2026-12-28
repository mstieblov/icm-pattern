import unittest
from icm_core import (
    BindingContext,
    IcmRegistry,
    IntentBinding,
    IntentContract,
    IntentInterceptor,
    RuntimeTraits,
    TraitPredicate,
)

PopulateCart = IntentContract[str, str](
    name="PopulateCart",
    description="Populates cart with SKU and returns cart ID",
)

SubmitOrder = IntentContract[str, list[str]](
    name="SubmitOrder",
    description="Submits order and returns executed step trace",
)


class TestPythonIcmKernel(unittest.TestCase):
    def test_setup_elevates_api_and_runs_deep_link_sync_barrier(self) -> None:
        registry = IcmRegistry[dict[str, str]]()
        driver_state: dict[str, str] = {}

        registry.register(
            IntentBinding(
                intent=PopulateCart,
                transport="api",
                traits=TraitPredicate(),
                execute_fn=lambda _ctx, sku: f"cart-{sku}",
                sync_barrier_fn=lambda ctx, cart_id: ctx.driver.__setitem__(
                    "deep_link", f"oxium://checkout/{cart_id}"
                ),
            )
        )

        registry.register(
            IntentBinding(
                intent=PopulateCart,
                transport="ui",
                traits=TraitPredicate(platform="android"),
                execute_fn=lambda _ctx, sku: f"ui-cart-{sku}",
            )
        )

        traits = RuntimeTraits(brand="brand-b", locale="de-DE", platform="android", viewport="mobile")
        cart_id, transport = registry.execute(
            PopulateCart,
            BindingContext(traits=traits, posture="SETUP", driver=driver_state),
            "SHOE-42",
        )

        self.assertEqual(transport, "api")
        self.assertEqual(cart_id, "cart-SHOE-42")
        self.assertEqual(driver_state["deep_link"], "oxium://checkout/cart-SHOE-42")

    def test_mobile_platform_specificity_and_locale_interceptor_composition(self) -> None:
        registry = IcmRegistry[list[str]]()

        registry.register(
            IntentBinding(
                intent=SubmitOrder,
                transport="ui",
                traits=TraitPredicate(brand="brand-b", platform="android"),
                execute_fn=lambda ctx, cid: [*ctx.driver, f"oxium-android-gpay:{cid}"],
            )
        )

        registry.register(
            IntentBinding(
                intent=SubmitOrder,
                transport="ui",
                traits=TraitPredicate(brand="brand-b", platform="ios"),
                execute_fn=lambda ctx, cid: [*ctx.driver, f"oxium-ios-applepay:{cid}"],
            )
        )

        registry.register_interceptor(
            IntentInterceptor(
                intent=SubmitOrder,
                transport="ui",
                traits=TraitPredicate(locale="de-DE"),
                before_fn=lambda ctx, _cid: ctx.driver.append("sepa-kyc-consent"),
            )
        )

        ios_de = RuntimeTraits(brand="brand-b", locale="de-DE", platform="ios", viewport="mobile")
        trace, transport = registry.execute(
            SubmitOrder,
            BindingContext(traits=ios_de, posture="TARGET", driver=[]),
            "c9",
        )

        self.assertEqual(transport, "ui")
        self.assertEqual(trace, ["sepa-kyc-consent", "oxium-ios-applepay:c9"])


if __name__ == "__main__":
    unittest.main()
