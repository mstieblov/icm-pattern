from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol

from icm_core import CausalProtocolRecord, SemanticSlotContract, classify_protocol_exchange


class OxiumLocatorLike(Protocol):
    def tap(self) -> None: ...
    def type_text(self, text: str) -> None: ...
    def scroll_until_visible(self, max_swipes: int = 5, dx: int = 0, dy: int = -500) -> None: ...
    def text(self) -> str: ...


class OxiumAppDriverLike(Protocol):
    def id(self, resource_id: str) -> OxiumLocatorLike: ...
    def open_deep_link(self, uri: str) -> None: ...


class OxiumNetMockLike(Protocol):
    def stub(self, method: str, path: str, status: int, json_body: dict[str, Any]) -> None: ...
    def drain_captured(self) -> list[dict[str, Any]]: ...


@dataclass(frozen=True)
class OxiumDriverHandle:
    app: OxiumAppDriverLike
    net: OxiumNetMockLike


@dataclass(frozen=True)
class OxiumSlot:
    test_id: str
    contract: SemanticSlotContract

    def resolve(self, app: OxiumAppDriverLike) -> OxiumLocatorLike:
        locator = app.id(self.test_id)
        if self.contract.scroll_policy is not None:
            locator.scroll_until_visible(max_swipes=self.contract.scroll_policy.max_swipes)
        return locator


def collect_netmock_causal_records(net: OxiumNetMockLike) -> tuple[CausalProtocolRecord, ...]:
    records: list[CausalProtocolRecord] = []
    for raw in net.drain_captured():
        classified = classify_protocol_exchange(
            method=raw["method"],
            url=raw["url"],
            status=raw["status"],
            request_body=raw.get("request_body"),
            response_body=raw.get("response_body"),
            trace_id=raw.get("trace_id"),
        )
        if classified is not None:
            records.append(classified)
    return tuple(records)
