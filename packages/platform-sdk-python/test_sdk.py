import json
import time
import unittest
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from platform_sdk import verify_token, has_entitlement


class PlatformTests(unittest.TestCase):
    def test_jwks_claims(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
        jwk.update(kid="test", alg="RS256", use="sig")
        issuer = "https://issuer.example.test"
        claims = dict(sub="user", iss=issuer, aud="training", entitlements=["training"],
                      iat=int(time.time()), exp=int(time.time()) + 900)
        def sign(claims, kind="at+jwt"):
            return jwt.encode(claims, key, algorithm="RS256", headers={"typ": kind, "kid": "test"})
        with patch.object(jwt.PyJWKClient, "fetch_data", return_value={"keys": [jwk]}):
            token = sign(claims)
            verified = verify_token(token, issuer, "training")
            self.assertTrue(has_entitlement(verified, "training"))
            self.assertFalse(has_entitlement(verified, "mocap"))
            for invalid, audience in [(token, "other"), (sign(claims, "JWT"), "training"),
                                      (sign({**claims, "exp": 1}), "training")]:
                with self.assertRaises(jwt.InvalidTokenError):
                    verify_token(invalid, issuer, audience)
