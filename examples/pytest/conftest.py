"""
pytest wiring for ICM (conftest.py):
1. `pytest_sessionstart` runs `diagnose_matrix()` BEFORE launching simulators or browsers.
2. `pytest_collection_modifyitems` prunes tests whose required Intents aren't supported
   on active RuntimeTraits (replaces stale `@pytest.mark.skipif(...)` decorators).
3. `buyer_icm` and `admin_icm` fixtures enable omnichannel Mobile + Web tests in one function.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parents[1] / "reference" / "python"))

from icm_core import IcmSession, RuntimeTraits, diagnose_matrix
from contracts import SubmitOrder
from registry import create_registry


def active_traits_from_env() -> RuntimeTraits:
    raw_flags = os.getenv("ICM_FLAGS", "")
    flags = frozenset(f.strip() for f in raw_flags.split(",") if f.strip())
    return RuntimeTraits(
        platform=os.getenv("ICM_PLATFORM", "android"),  # type: ignore[arg-type]
        viewport=os.getenv("ICM_VIEWPORT", "mobile"),   # type: ignore[arg-type]
        flags=flags,
    )


def pytest_sessionstart(session: Any) -> None:
    """Fails fast before booting any device/browser if the matrix is missing required bindings."""
    registry = create_registry()
    matrix = (
        RuntimeTraits(platform="android", viewport="mobile"),
        RuntimeTraits(platform="ios", viewport="mobile"),
        RuntimeTraits(platform="web", viewport="desktop"),
    )
    report = diagnose_matrix(registry, matrix, (SubmitOrder,))
    if not report["healthy"]:
        raise RuntimeError(f"ICM Matrix Doctor failed at session start: {report}")


def pytest_collection_modifyitems(config: Any, items: list[Any]) -> None:
    """Dynamically skips tests whose `@pytest.mark.icm_requires(Intent)` isn't bound on active traits."""
    import pytest  # imported lazily so repo stays zero-dependency outside pytest runs

    registry = create_registry()
    traits = active_traits_from_env()
    for item in items:
        marker = item.get_closest_marker("icm_requires")
        if marker is not None:
            for intent in marker.args:
                if not registry.supports(intent, traits, ("ui",)):
                    item.add_marker(
                        pytest.mark.skip(
                            reason=f"ICM capability '{intent.name}' not bound for {traits}"
                        )
                    )


def make_session(driver: Any, traits: RuntimeTraits, shard: str = "gw0") -> IcmSession[Any]:
    return IcmSession(create_registry(), traits, driver, shard_namespace=shard)
