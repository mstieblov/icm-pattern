from __future__ import annotations

from typing import Callable

from icm_core import IcmRegistry
from adapter.driver import SeleniumDriverLike
from domains.auth.register import register_auth_domain
from domains.catalog.register import register_catalog_domain
from domains.checkout.register import register_checkout_domain


def create_registry(
    base_url: str,
    api_login_fn: Callable[[str], str],
    api_cart_fn: Callable[[str], str],
) -> IcmRegistry[SeleniumDriverLike]:
    registry: IcmRegistry[SeleniumDriverLike] = IcmRegistry()
    register_auth_domain(registry, base_url, api_login_fn)
    register_catalog_domain(registry, base_url, api_cart_fn)
    register_checkout_domain(registry)
    return registry
