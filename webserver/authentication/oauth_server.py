"""This app as an OAuth server, for the CLI (ADR-0013).

Only the device flow and revocation are mounted: the CLI asks for a code, a
signed-in person approves it in a browser, and the CLI polls for its tokens.
`allauth.idp.urls` would also mount the authorization-code flow, userinfo,
logout and OpenID discovery, none of which the CLI uses.
"""

from functools import wraps

from allauth.idp.oidc import views
from django.http import (
    HttpRequest,
    HttpResponse,
    HttpResponseForbidden,
    JsonResponse,
)
from django.urls import include, path

CLI_CLIENT_ID = "math3d-cli"
# Create scenes as the user, and update the user's scenes.
SCENES_WRITE_SCOPE = "scenes:write"
# List the user's scenes.
SCENES_READ_SCOPE = "scenes:read"


def may_use_cli(user) -> bool:
    """
    Staff only, for now (ADR-0013): a shared approval link can still talk
    someone into approving another person's code.
    """
    return user.is_staff


def device_authorization(request: HttpRequest) -> HttpResponse:
    """allauth's approval page, which sends a signed-out visitor to sign in."""
    if request.user.is_authenticated and not may_use_cli(request.user):
        return HttpResponseForbidden(
            "The math3d CLI is not available to this account.",
            content_type="text/plain",
        )
    return views.device_authorization(request)


def _refusing_resource(view):
    """
    Refuses RFC 8707's `resource` parameter, which the CLI doesn't send:
    allauth answers a malformed one with a 500, and stores any other at
    whatever size it arrives.
    """

    # wraps() carries the view's csrf_exempt mark over.
    @wraps(view)
    def wrapped(request: HttpRequest) -> HttpResponse:
        if "resource" in request.POST:
            return JsonResponse({"error": "invalid_target"}, status=400)
        return view(request)

    return wrapped


# allauth reverses these names under the `idp:oidc` namespace.
_oidc_urlpatterns = [
    path("identity/o/device", device_authorization, name="device_authorization"),
    path(
        "identity/o/api/device/code",
        _refusing_resource(views.device_code),
        name="device_code",
    ),
    path("identity/o/api/token", _refusing_resource(views.token), name="token"),
    path("identity/o/api/revoke", views.revoke, name="revoke"),
]

urlpatterns = [
    path("", include((_oidc_urlpatterns, "oidc"))),
]
