"""Verify platform access tokens and read their product claims."""
from functools import lru_cache

import jwt


@lru_cache(maxsize=16)
def _keys(issuer):
    return jwt.PyJWKClient(issuer.rstrip("/") + "/.well-known/jwks.json", timeout=5)


def verify_token(token, issuer, audience):
    """Use a configured issuer and the consuming app's registered client ID."""
    if not issuer or not audience:
        raise ValueError("Configure issuer and audience")
    header = jwt.get_unverified_header(token)
    if header.get("alg") != "RS256" or header.get("typ") != "at+jwt":
        raise jwt.InvalidTokenError("Expected an RS256 access token")
    key = _keys(issuer).get_signing_key_from_jwt(token)
    return jwt.decode(token, key.key, algorithms=["RS256"], issuer=issuer, audience=audience,
                      options={"require": ["exp", "iat", "iss", "aud", "sub"]})


def has_entitlement(claims, product):
    grants = claims.get("entitlements")
    return isinstance(grants, list) and product in grants
