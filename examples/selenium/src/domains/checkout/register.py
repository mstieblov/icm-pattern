from __future__ import annotations

from core import (
    DomainOutcome,
    IcmRegistry,
    IntentBinding,
    TraitPredicate,
    TransitionEvidence,
    ok_outcome,
    rejected_outcome,
)
from adapter.driver import SeleniumDriverLike
from domains.checkout.facet import CheckoutFacet, SubmitOrder


def order_confirmed_oracle(ev: TransitionEvidence[DomainOutcome[str, str]]) -> None:
    if ev.output.status != "ok" or not ev.output.value:
        raise AssertionError(f"Expected ok checkout outcome, got: {ev.output}")
    if not ev.causal_requests or not ev.causal_requests[0].semantic_ok:
        raise AssertionError(f"Causal mutation failed: {ev.causal_requests}")
    if ev.console_faults:
        raise AssertionError(f"Unexpected console faults: {ev.console_faults}")


def register_checkout_domain(registry: IcmRegistry[SeleniumDriverLike]) -> None:
    registry.register(
        IntentBinding(
            binding_id="checkout:selenium-ui",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(platform="web"),
            execute_fn=lambda runtime, inp: (
                (lambda ok, val: ok_outcome(val) if ok else rejected_outcome(val))(
                    *CheckoutFacet.submit_payment(runtime.driver, inp.card_token)
                )
            ),
        )
    )
