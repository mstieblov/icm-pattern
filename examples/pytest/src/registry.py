from __future__ import annotations

from icm_core import IcmRegistry
from domains.checkout_domain import register_checkout_and_backoffice_domains
from domains.setup_domains import AppDriverLike, register_auth_and_cart_domains


def create_registry() -> IcmRegistry[AppDriverLike]:
    registry: IcmRegistry[AppDriverLike] = IcmRegistry()
    register_auth_and_cart_domains(registry)
    register_checkout_and_backoffice_domains(registry)
    return registry
