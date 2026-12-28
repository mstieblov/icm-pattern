from __future__ import annotations

from icm_core import IcmRegistry
from domains.auth.register import register_auth_domain
from domains.catalog.register import register_catalog_domain
from domains.checkout.register import register_checkout_domain
from adapter.driver import OxiumDriverHandle


def create_registry() -> IcmRegistry[OxiumDriverHandle]:
    registry: IcmRegistry[OxiumDriverHandle] = IcmRegistry()
    register_auth_domain(registry)
    register_catalog_domain(registry)
    register_checkout_domain(registry)
    return registry
