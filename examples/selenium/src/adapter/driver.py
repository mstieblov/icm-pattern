from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol

from icm_core import CausalProtocolRecord, SemanticSlotContract, classify_protocol_exchange


class WebElementLike(Protocol):
    def click(self) -> None: ...
    def send_keys(self, text: str) -> None: ...
    def get_attribute(self, name: str) -> str | None: ...
    @property
    def text(self) -> str: ...


class SeleniumDriverLike(Protocol):
    current_url: str
    def get(self, url: str) -> None: ...
    def add_cookie(self, cookie_dict: dict[str, Any]) -> None: ...
    def find_element(self, by: str, value: str) -> WebElementLike: ...


@dataclass(frozen=True)
class SeleniumSlot:
    """Lazy element resolver — never caches stale WebElement references."""
    by: str
    value: str
    contract: SemanticSlotContract

    def locate(self, driver: SeleniumDriverLike) -> WebElementLike:
        return driver.find_element(self.by, self.value)


@dataclass
class BiDiCausalEnvelope:
    """
    Captures WebDriver BiDi `network.responseCompleted` and `log.entryAdded` events.
    Degrades cleanly to Surface-only verification on legacy W3C-only Selenium grids.
    """
    bidi_enabled: bool = True
    causal_requests: list[CausalProtocolRecord] = field(default_factory=list)
    console_faults: list[str] = field(default_factory=list)

    def record_network(self, method: str, url: str, status: int, body: Any = None) -> None:
        if not self.bidi_enabled:
            return
        classified = classify_protocol_exchange(method, url, status, response_body=body)
        if classified is not None:
            self.causal_requests.append(classified)

    def record_log_error(self, message: str) -> None:
        if self.bidi_enabled:
            self.console_faults.append(message)
