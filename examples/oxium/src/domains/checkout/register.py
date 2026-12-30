from __future__ import annotations

from core import (
    BindingContext,
    DomainOutcome,
    IcmRegistry,
    IntentBinding,
    TraitPredicate,
    TransitionEvidence,
    ok_outcome,
    rejected_outcome,
)
from domains.checkout.facet import OrderReceipt, OxiumCheckoutFacet, SubmitOrder, SubmitOrderIn
from adapter.driver import OxiumDriverHandle


def order_confirmed_oracle(ev: TransitionEvidence[DomainOutcome[OrderReceipt, str]]) -> None:
    if ev.output.status != "ok" or ev.output.value is None:
        raise AssertionError(f"Expected ok outcome, got: {ev.output}")
    if not ev.causal_requests:
        raise AssertionError("Expected at least one causal NetMock request")
    if not ev.causal_requests[0].semantic_ok:
        raise AssertionError(f"Order mutation failed: {ev.causal_requests[0]}")
    if ev.console_faults:
        raise AssertionError(f"Unexpected runtime faults: {ev.console_faults}")


def register_checkout_domain(registry: IcmRegistry[OxiumDriverHandle]) -> None:
    def execute_checkout(
        runtime: BindingContext[OxiumDriverHandle], inp: SubmitOrderIn
    ) -> DomainOutcome[OrderReceipt, str]:
        if inp.simulate_error == "CARD_EXPIRED":
            runtime.driver.net.stub(
                "POST", "/v2/orders", 422, {"code": "CARD_EXPIRED", "message": "Expired card"}
            )
            runtime.driver.app.id("checkout_pay_btn").tap()
            return rejected_outcome("CARD_EXPIRED", "Expired card")
        order_id = OxiumCheckoutFacet.submit(runtime.driver.app)
        return ok_outcome(OrderReceipt(order_id=order_id))

    for platform in ("android", "ios"):
        registry.register(
            IntentBinding(
                binding_id=f"checkout:oxium-{platform}",
                intent=SubmitOrder,
                transport="ui",
                traits=TraitPredicate(platform=platform),  # type: ignore[arg-type]
                execute_fn=execute_checkout,
            )
        )
