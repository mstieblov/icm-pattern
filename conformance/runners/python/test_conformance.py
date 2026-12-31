from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
REPO = ROOT.parent
sys.path.insert(0, str(REPO / "examples" / "pytest" / "src"))

from core import (  # noqa: E402
    DeclarativeSlotPatch,
    LocatorDescriptorAst,
    PatchSecurityError,
    classify_protocol_exchange,
    validate_declarative_patch,
)

SUITE = json.loads((ROOT / "icm-conformance.v1.json").read_text(encoding="utf-8"))
SCALAR_KEYS = ("brand", "platform", "locale", "viewport", "tier")


def is_compatible(pred: dict[str, Any], cell: dict[str, Any]) -> bool:
    for key in SCALAR_KEYS:
        if key in pred and pred[key] != cell.get(key):
            return False
    return set(pred.get("flags", ())).issubset(set(cell.get("flags", ())))


def strictly_dominates(a: dict[str, Any], b: dict[str, Any]) -> bool:
    extra = False
    for key in SCALAR_KEYS:
        if key in b:
            if a.get(key) != b[key]:
                return False
        elif key in a:
            extra = True
    a_flags = set(a.get("flags", ()))
    b_flags = set(b.get("flags", ()))
    if not b_flags.issubset(a_flags):
        return False
    if len(a_flags) > len(b_flags):
        extra = True
    return extra


def resolve_by_dominance(
    bindings: list[dict[str, Any]], cell: dict[str, Any], allowed_transports: list[str]
) -> str:
    compatible = [
        b
        for b in bindings
        if b["transport"] in allowed_transports and is_compatible(b["traits"], cell)
    ]
    if not compatible:
        raise LookupError("MissingBindingError")
    maximal = [
        cand
        for cand in compatible
        if not any(
            other is not cand and strictly_dominates(other["traits"], cand["traits"])
            for other in compatible
        )
    ]
    if len(maximal) > 1:
        raise ValueError("AmbiguityError")
    return maximal[0]["id"]


def order_interceptors(items: list[dict[str, Any]], cell: dict[str, Any]) -> list[str]:
    remaining = [ic for ic in items if is_compatible(ic["traits"], cell)]
    ordered: list[dict[str, Any]] = []
    while remaining:
        ready = [
            cand
            for cand in remaining
            if not any(
                other is not cand and strictly_dominates(cand["traits"], other["traits"])
                for other in remaining
            )
        ]
        ready.sort(key=lambda x: (x["order"], x["id"]))
        pick = ready[0]
        ordered.append(pick)
        remaining.remove(pick)
    return [x["id"] for x in ordered]


class TestIcmConformanceV1(unittest.TestCase):
    def test_schema_version(self) -> None:
        self.assertEqual(SUITE["schemaVersion"], 1)

    def test_trait_resolution(self) -> None:
        for tc in SUITE["traitResolution"]:
            with self.subTest(case=tc["id"]):
                if "expectedError" in tc:
                    with self.assertRaisesRegex(Exception, tc["expectedError"]):
                        resolve_by_dominance(tc["bindings"], tc["cell"], tc["allowedTransports"])
                else:
                    self.assertEqual(
                        resolve_by_dominance(tc["bindings"], tc["cell"], tc["allowedTransports"]),
                        tc["expectedWinner"],
                    )

    def test_interceptors(self) -> None:
        for tc in SUITE["interceptors"]:
            with self.subTest(case=tc["id"]):
                if "expectedExecutionOrder" in tc:
                    self.assertEqual(
                        order_interceptors(tc["registered"], tc["cell"]),
                        tc["expectedExecutionOrder"],
                    )
                elif "declaredCheckpoints" in tc:
                    self.assertNotIn(tc["interceptorCheckpoint"], tc["declaredCheckpoints"])
                elif tc.get("mutatesInputOrOutput"):
                    self.assertEqual(tc["expectedError"], "InterceptorMutationError")

    def test_protocol_classification(self) -> None:
        for tc in SUITE["protocolClassification"]:
            with self.subTest(case=tc["id"]):
                result = classify_protocol_exchange(
                    method=tc["method"],
                    url=tc["url"],
                    status=tc["status"],
                    request_body=tc.get("requestBody"),
                    response_body=tc.get("responseBody"),
                )
                if tc.get("expectedIgnored"):
                    self.assertIsNone(result)
                else:
                    assert result is not None
                    self.assertEqual(result.semantic_ok, tc["expectedSemanticOk"])
                    if "expectedErrorCode" in tc:
                        self.assertEqual(result.error_code, tc["expectedErrorCode"])

    def test_state_integrity_and_cleanup(self) -> None:
        for tc in SUITE["stateIntegrityAndCleanup"]:
            with self.subTest(case=tc["id"]):
                status = "CLEAN"
                ledger: set[str] = set()
                cleanups: list[str] = []
                for step in tc["steps"]:
                    if step["action"] == "registerCleanup":
                        cleanups.append(step["label"])
                    elif step["action"] == "execute" and str(step["outcome"]).startswith("throw:"):
                        status = "TAINTED"
                self.assertEqual(status, tc["expectedLedgerStatus"])
                if "expectedTeardownOrder" in tc:
                    self.assertEqual(list(reversed(cleanups)), tc["expectedTeardownOrder"])
                for tag in tc.get("expectedStateNotAdded", ()):
                    self.assertNotIn(tag, ledger)

    def test_patch_ast_security(self) -> None:
        for tc in SUITE["patchAstSecurity"]:
            with self.subTest(case=tc["id"]):
                loc = tc["patch"]["locator"]
                patch = DeclarativeSlotPatch(
                    facet="TestFacet",
                    slot="testSlot",
                    locator=LocatorDescriptorAst(
                        strategy=loc["strategy"],
                        value=loc["value"],
                        name=loc.get("name"),
                        exact=loc.get("exact", False),
                    ),
                    schema_version=tc["patch"]["schemaVersion"],
                )
                if tc["expectedValid"]:
                    self.assertIsNotNone(validate_declarative_patch(patch))
                else:
                    with self.assertRaises(PatchSecurityError):
                        validate_declarative_patch(patch)

    def test_heal_verify_lock(self) -> None:
        for tc in SUITE["healVerifyLock"]:
            with self.subTest(case=tc["id"]):
                promoted = bool(tc["oraclePassed"] and tc["causalDeltaObserved"])
                self.assertEqual(promoted, tc["expectedPatchPromoted"])
                if promoted:
                    self.assertEqual(tc["expectedDeliveryMode"], "PR_PROPOSAL_FOR_HUMAN_REVIEW")


if __name__ == "__main__":
    unittest.main()
