import unittest
from icm_core import (
    BindingContext,
    DeclarativeSlotPatch,
    DomainOutcome,
    HealVerifyLockCoordinator,
    IcmAttributionError,
    IcmRegistry,
    IcmSession,
    IntentBinding,
    IntentContract,
    IntentInterceptor,
    LocatorDescriptorAst,
    PatchSecurityError,
    PreconditionViolationError,
    RuntimeTraits,
    TraitPredicate,
    classify_protocol_exchange,
    diagnose_matrix,
    ok_outcome,
    project_intents_to_mcp_tools,
    rejected_outcome,
    validate_declarative_patch,
)

Authenticate = IntentContract[str, str](
    name="Authenticate",
    description="Authenticates mobile or web session",
    postconditions=("Authenticated",),
)

PopulateCart = IntentContract[str, str](
    name="PopulateCart",
    description="Populates cart with SKU and returns cart ID",
    preconditions=("Authenticated",),
    postconditions=("CartPopulated",),
)

SubmitOrder = IntentContract[str, DomainOutcome[list[str], str]](
    name="SubmitOrder",
    description="Submits order and returns executed step trace or rejection",
    preconditions=("Authenticated", "CartPopulated"),
    postconditions=("OrderConfirmed",),
    invalidates=("CartPopulated",),
)


class TestHardenedPythonIcmKernel(unittest.TestCase):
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

        traits = RuntimeTraits(brand="brand-b", locale="de-DE", platform="android", viewport="mobile")
        cart_id, transport = registry.execute(
            PopulateCart,
            BindingContext(traits=traits, posture="SETUP", driver=driver_state),
            "SHOE-42",
        )

        self.assertEqual(transport, "api")
        self.assertEqual(cart_id, "cart-SHOE-42")
        self.assertEqual(driver_state["deep_link"], "oxium://checkout/cart-SHOE-42")

    def test_state_ledger_negative_outcomes_and_lifo_saga_rollback(self) -> None:
        rollback_log: list[str] = []
        registry = IcmRegistry[None]()

        registry.register(
            IntentBinding(
                intent=Authenticate,
                transport="api",
                traits=TraitPredicate(),
                execute_fn=lambda ctx, user: f"{ctx.shard_namespace}:{user}",
                compensate_fn=lambda _ctx, tok: rollback_log.append(f"revoke:{tok}"),
            )
        ).register(
            IntentBinding(
                intent=PopulateCart,
                transport="api",
                traits=TraitPredicate(),
                execute_fn=lambda ctx, sku: f"{ctx.shard_namespace}:{sku}",
                compensate_fn=lambda _ctx, cid: rollback_log.append(f"release:{cid}"),
            )
        ).register(
            IntentBinding(
                intent=SubmitOrder,
                transport="ui",
                traits=TraitPredicate(platform="ios"),
                execute_fn=lambda _ctx, mode: (
                    rejected_outcome("CARD_EXPIRED")
                    if mode == "expired"
                    else ok_outcome(["apple-pay-confirmed"])
                ),
            )
        )

        ios_traits = RuntimeTraits(brand="brand-a", locale="en-US", platform="ios", viewport="mobile")
        session = IcmSession(registry, ios_traits, None, shard_namespace="py-shard-4")

        with self.assertRaises(PreconditionViolationError):
            session.setup(PopulateCart, "PRO-1")

        session.setup(Authenticate, "emkn")
        session.setup(PopulateCart, "PRO-1")
        self.assertEqual(session.active_states, ("Authenticated", "CartPopulated"))

        rej = session.target_expect_rejection(SubmitOrder, "expired")
        self.assertEqual(rej.output.code, "CARD_EXPIRED")
        self.assertNotIn("OrderConfirmed", session.active_states)

        ok_ev = session.target(SubmitOrder, "valid")
        self.assertEqual(ok_ev.output.status, "ok")
        self.assertEqual(session.active_states, ("Authenticated", "OrderConfirmed"))

        errors = session.teardown()
        self.assertEqual(errors, [])
        self.assertEqual(rollback_log, ["release:py-shard-4:PRO-1", "revoke:py-shard-4:emkn"])

    def test_mid_flow_checkpoints_attribution_patch_security_and_doctor(self) -> None:
        with self.assertRaises(PatchSecurityError):
            validate_declarative_patch(
                DeclarativeSlotPatch(
                    facet="PayFacet",
                    slot="cta",
                    locator=LocatorDescriptorAst(strategy="testId", value='x"); exec("import os'),
                )
            )

        gql = classify_protocol_exchange(
            "POST",
            "https://api.example/graphql",
            200,
            request_body={"operationName": "SubmitCheckout"},
            response_body={"errors": [{"extensions": {"code": "SEPA_IBAN_BLOCKED"}}]},
        )
        self.assertIsNotNone(gql)
        assert gql is not None
        self.assertFalse(gql.semantic_ok)
        self.assertEqual(gql.error_code, "SEPA_IBAN_BLOCKED")

        coordinator = HealVerifyLockCoordinator()
        registry = IcmRegistry[list[str]]()

        session_holder: dict[str, IcmSession[list[str]]] = {}

        def run_auth(ctx: BindingContext[list[str]], user: str) -> str:
            ctx.driver.append("step1")
            ctx.checkpoint("kyc")
            session_holder["s"].stage_tentative_patch(
                DeclarativeSlotPatch(
                    facet="LoginFacet",
                    slot="btn",
                    locator=LocatorDescriptorAst(strategy="id", value="login_v2"),
                )
            )
            return f"tok-{user}"

        registry.register(
            IntentBinding(
                binding_id="android-auth",
                intent=Authenticate,
                transport="ui",
                traits=TraitPredicate(platform="android"),
                execute_fn=run_auth,
            )
        ).register_interceptor(
            IntentInterceptor(
                interceptor_id="de-kyc-hook",
                intent=Authenticate,
                traits=TraitPredicate(locale="de-DE"),
                checkpoints={"kyc": lambda ctx, _u: ctx.driver.append("step2-de-kyc")},
            )
        )

        traits = RuntimeTraits(brand="brand-b", locale="de-DE", platform="android", viewport="mobile")
        session = IcmSession(registry, traits, [], coordinator=coordinator)
        session_holder["s"] = session

        ev = session.target(Authenticate, "max")
        self.assertEqual(ev.checkpoints_visited, ("kyc",))

        with self.assertRaises(RuntimeError):
            session.verify(lambda _e: (_ for _ in ()).throw(RuntimeError("Oracle failed")), ev)
        self.assertEqual(len(coordinator.committed_patches), 0)

        ev2 = session.target(Authenticate, "max")
        session.verify(lambda e: self.assertEqual(e.output, "tok-max"), ev2)
        self.assertEqual(len(coordinator.committed_patches), 1)

        diag = diagnose_matrix(
            registry,
            (
                traits,
                RuntimeTraits(brand="brand-b", locale="en-US", platform="ios", viewport="mobile"),
            ),
            (Authenticate,),
        )
        self.assertFalse(diag["healthy"])
        self.assertEqual(len(diag["missing_targets"]), 1)
        self.assertEqual(len(project_intents_to_mcp_tools((Authenticate,))), 2)

        # Verify interceptor fault attribution
        registry.register_interceptor(
            IntentInterceptor(
                interceptor_id="broken-hook",
                intent=Authenticate,
                traits=TraitPredicate(brand="brand-b"),
                checkpoints={"kyc": lambda _ctx, _u: (_ for _ in ()).throw(ValueError("KYC down"))},
            )
        )
        with self.assertRaises(IcmAttributionError) as ctx_err:
            session.target(Authenticate, "max")
        self.assertEqual(ctx_err.exception.component_id, "broken-hook")


if __name__ == "__main__":
    unittest.main()
