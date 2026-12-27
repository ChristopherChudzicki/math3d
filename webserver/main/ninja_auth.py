from allauth.idp.oidc.contrib.ninja.security import TokenAuth
from django.conf import settings
from django.http import HttpRequest
from ninja.errors import HttpError
from ninja.security import SessionAuth

from authentication.oauth_server import (
    SCENES_READ_SCOPE,
    SCENES_WRITE_SCOPE,
    may_use_cli,
)

# django-ninja's cookie auth runs its own CSRF check, instantiating
# CsrfViewMiddleware directly (ninja/security/apikey.py) rather than reading
# MIDDLEWARE, so settings.py dropping the middleware never reaches these views.
session_auth = SessionAuth(csrf=not settings.DISABLE_CSRF)


def has_bearer_token(request: HttpRequest) -> bool:
    # split(), as oauthlib reads the header. Answering only this keeps the
    # token out of a caller's locals, which a crash report would carry.
    scheme = request.headers.get("Authorization", "").lower().split()[:1]
    return scheme == ["bearer"]


class ApiTokenAuth(TokenAuth):
    """
    A bearer token from this app's OAuth server (ADR-0013); sets request.user.

    No bearer header returns None. A bad token (unknown, expired, wrong scope,
    or not a CLI user's) raises 401, since allauth's None would let
    `create_scene` save the scene as anonymous.
    """

    openapi_type = "http"
    openapi_scheme = "bearer"

    def __call__(self, request: HttpRequest):
        if not has_bearer_token(request):
            return None
        try:
            token = super().__call__(request)
        except ValueError as error:
            # oauthlib refuses to parse a malformed query string.
            raise HttpError(400, "Malformed request.") from error
        # allauth leaves request.user alone for a token with no user.
        if token is None or token.user is None or not may_use_cli(token.user):
            raise HttpError(401, "Invalid or expired token.")
        return token


scenes_write_token_auth = ApiTokenAuth(scope=SCENES_WRITE_SCOPE)
scenes_read_token_auth = ApiTokenAuth(scope=SCENES_READ_SCOPE)
# Any valid token, whatever its scopes: enough to ask whose token it is.
any_token_auth = ApiTokenAuth(scope=[])
