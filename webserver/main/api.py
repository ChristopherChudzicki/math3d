from django.core.exceptions import RequestDataTooBig
from django.http import HttpRequest
from ninja import NinjaAPI
from ninja.errors import AuthenticationError, ValidationError

api = NinjaAPI(
    title="Math3d API",
    version="1.0.0",
    urls_namespace="v1",
    # Top-level tag metadata. django-ninja only emits tag *names* on operations
    # (via add_router(tags=...) below); the descriptions/grouping order come from
    # this list. The allauth link is a markdown link in the description because
    # Swagger UI (this API's /v1/docs) renders markdown in tag descriptions
    # reliably, whereas its support for tag-level `externalDocs` is spotty.
    openapi_extra={
        "tags": [
            {
                "name": "Scenes",
                "description": "Saved 3D scenes: create, read, update, and delete.",
            },
            {
                "name": "Auth",
                "description": (
                    "Current-user profile and account deletion. Signing in and "
                    "out is served by the separate allauth headless API; see "
                    "its [interactive API docs](/_allauth/openapi.html)."
                ),
            },
            {
                "name": "Legacy Scenes",
                "description": (
                    "Legacy v0-format scenes (`dehydrated` blobs), retained for "
                    "backward compatibility. Prefer **Scenes** for new work."
                ),
            },
        ]
    },
)


@api.exception_handler(AuthenticationError)
def on_authentication_error(request: HttpRequest, exc: AuthenticationError):
    # v0 parity: session/cookie auth cannot send a compliant WWW-Authenticate
    # challenge, so we return 403 (not Ninja's default 401), matching DRF.
    return api.create_response(request, {"detail": "Forbidden."}, status=403)


@api.exception_handler(RequestDataTooBig)
def on_request_data_too_big(request: HttpRequest, exc: RequestDataTooBig):
    # Left to Django, this is a 400 logged at ERROR, so each anonymous oversized
    # POST would become a Sentry event.
    return api.create_response(
        request, {"detail": "Request body too large."}, status=413
    )


# A body can hold tens of thousands of one-character fields that each fail.
MAX_ERRORS_LISTED = 20


@api.exception_handler(ValidationError)
def on_validation_error(request: HttpRequest, exc: ValidationError):
    from scenes.math_refusals import count_refused_math

    listed = exc.errors[:MAX_ERRORS_LISTED]
    count_refused_math(request, listed)
    return api.create_response(request, {"detail": listed}, status=422)


from authentication.api import router as auth_router
from scenes.api import (
    examples_router,
    legacy_router,
    me_router,
    scenes_router,
)

api.add_router("/me", auth_router, tags=["Auth"])
api.add_router("/scenes", scenes_router, tags=["Scenes"])
api.add_router("/me", me_router, tags=["Scenes"])
api.add_router("/examples", examples_router, tags=["Scenes"])
api.add_router("/legacy_scenes", legacy_router, tags=["Legacy Scenes"])
