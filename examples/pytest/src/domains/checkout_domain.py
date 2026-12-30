from __future__ import annotations

from core import (
    BindingContext,
    DomainOutcome,
    IcmRegistry,
    IntentBinding,
    IntentInterceptor,
    TraitPredicate,
    ok_outcome,
    rejected_outcome,
)
from contracts import (
    ApproveFlaggedOrder,
    ApproveFlaggedOrderIn,
    ApproveFlaggedOrderOut,
    OrderReceipt,
    SubmitOrder,
    SubmitOrderIn,
)
from domains.setup_domains import AppDriverLike, PAY_CTA_SLOT


def register_checkout_and_backoffice_domains(registry: IcmRegistry[AppDriverLike]) -> None:
    def submit_android(
        runtime: BindingContext[AppDriverLike], inp: SubmitOrderIn
    ) -> DomainOutcome[OrderReceipt, str]:
        runtime.checkpoint("payment-compliance")
        runtime.driver.tap_slot("checkout_pay_btn", PAY_CTA_SLOT)
        if inp.card_token == "tok_expired":
            return rejected_outcome("CARD_EXPIRED", "Card expired")
        return ok_outcome(OrderReceipt(order_id=f"AND-{inp.cart_id}", total="$99.00"))

    def submit_ios(
        runtime: BindingContext[AppDriverLike], inp: SubmitOrderIn
    ) -> DomainOutcome[OrderReceipt, str]:
        runtime.checkpoint("payment-compliance")
        runtime.driver.tap_slot("apple_pay_confirm", PAY_CTA_SLOT)
        if inp.card_token == "tok_expired":
            return rejected_outcome("CARD_EXPIRED", "Card expired")
        return ok_outcome(OrderReceipt(order_id=f"IOS-{inp.cart_id}", total="$99.00"))

    def submit_web(
        runtime: BindingContext[AppDriverLike], inp: SubmitOrderIn
    ) -> DomainOutcome[OrderReceipt, str]:
        runtime.checkpoint("payment-compliance")
        runtime.driver.tap_slot("checkout-submit-btn", PAY_CTA_SLOT)
        if inp.card_token == "tok_expired":
            return rejected_outcome("CARD_EXPIRED", "Card expired")
        return ok_outcome(OrderReceipt(order_id=f"WEB-{inp.cart_id}", total="$99.00"))

    registry.register(
        IntentBinding(
            binding_id="checkout:ui-android",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(platform="android"),
            execute_fn=submit_android,
        )
    )
    registry.register(
        IntentBinding(
            binding_id="checkout:ui-ios",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(platform="ios"),
            execute_fn=submit_ios,
        )
    )
    registry.register(
        IntentBinding(
            binding_id="checkout:ui-web",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(platform="web"),
            execute_fn=submit_web,
        )
    )

    # Cross-cutting compliance step attached once at checkpoint('payment-compliance')
    registry.register_interceptor(
        IntentInterceptor(
            interceptor_id="checkout:terms-v2",
            intent=SubmitOrder,
            transport="ui",
            traits=TraitPredicate(flags=frozenset({"terms_v2"})),
            checkpoints={
                "payment-compliance": lambda runtime, _inp: runtime.driver.tap_slot(
                    "terms_v2_consent", PAY_CTA_SLOT
                )
            },
        )
    )

    # Admin Backoffice capability (only exists on Web, auto-pruned on mobile by pytest hook)
    registry.register(
        IntentBinding(
            binding_id="backoffice:approve-web",
            intent=ApproveFlaggedOrder,
            transport="ui",
            traits=TraitPredicate(platform="web"),
            execute_fn=lambda runtime, inp: (
                runtime.driver.tap_slot("approve-order-btn", PAY_CTA_SLOT),
                ApproveFlaggedOrderOut(order_id=inp.order_id, approved=True),
            )[1],
        )
    )
