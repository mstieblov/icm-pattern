"""
Thin Robot Framework keyword bridge over the domain-sliced ICM registry.
Contains ZERO business logic, selectors, or domain definitions.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import IcmSession, RuntimeTraits
from registry import INTENTS, create_registry, resolve_oracle


class IcmRobotLibrary:
    ROBOT_LIBRARY_SCOPE = "TEST"

    def __init__(
        self,
        platform: str = "web",
        viewport: str = "desktop",
        flags: str = "",
        driver: dict[str, Any] | None = None,
    ) -> None:
        parsed_flags = frozenset(f.strip() for f in flags.split(",") if f.strip())
        traits = RuntimeTraits(
            platform=platform,  # type: ignore[arg-type]
            viewport=viewport,  # type: ignore[arg-type]
            flags=parsed_flags,
        )
        self._session = IcmSession(
            create_registry(),
            traits,
            driver if driver is not None else {"events": []},
        )

    def setup_intent(self, intent_name: str, **kwargs: Any) -> Any:
        return self._session.setup(INTENTS[intent_name], kwargs)

    def target_intent(self, intent_name: str, **kwargs: Any) -> Any:
        return self._session.target(INTENTS[intent_name], kwargs)

    def target_intent_expect_rejection(self, intent_name: str, **kwargs: Any) -> Any:
        return self._session.target_expect_rejection(INTENTS[intent_name], kwargs)

    def verify_oracle(self, oracle_name: str, evidence: Any, expected_code: str | None = None) -> None:
        self._session.verify(resolve_oracle(oracle_name, expected_code), evidence)

    def teardown_icm(self) -> list[BaseException]:
        return self._session.teardown()
