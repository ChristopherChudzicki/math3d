import logging
from typing import Any

import sentry_sdk
from sentry_sdk.integrations.django import DjangoIntegration
from sentry_sdk.integrations.logging import LoggingIntegration

# allauth's views, and the adapter hooks they call, hold the client secret, the
# PKCE verifier and the user's tokens in their locals; its OAuth server's hold
# the CLI's tokens and device codes. Matching the mount points instead of
# variable names survives allauth renaming them.
SECRET_ROUTE_PREFIXES = ("/_allauth/", "/identity/")

# On scene routes allauth's OAuth server looks up the CLI's bearer token, which
# its frames, and Django's beneath them, then hold.
OAUTH_SERVER_MODULE_PREFIX = "allauth.idp."

# Its frames, and the cache's beneath them, hold a client's IP or the hash it is
# stored under.
THROTTLE_MODULE = "scenes.throttle"

# Header and query-param names that carry a client's IP or identity. The SDK
# filters auth, token, session, csrf and similar names on its own.
_IDENTITY_TERMS = ["forwarded", "-ip", "remote-", "via", "-user"]


def init_sentry(**options: Any) -> None:
    """`sentry_sdk.init` with what this app sends; the test fixture uses it too."""
    sentry_sdk.init(
        integrations=[
            # Cache keys can identify a client: allauth's rate limits put the IP
            # in theirs, and scenes/throttle.py a hash of it.
            DjangoIntegration(cache_spans=False),
            # Only errors become events. Warnings, such as rejected sign-in
            # input anyone can send, stay breadcrumbs.
            LoggingIntegration(level=None, event_level=logging.ERROR),
        ],
        # A stack on a logged error carries its frames' locals; during sign-in
        # those hold the client secret and the user's tokens.
        attach_stacktrace=False,
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            # Sign-in bodies carry OAuth tokens.
            "http_bodies": [],
            "http_headers": {"request": {"mode": "denylist", "terms": _IDENTITY_TERMS}},
            "url_query_params": {"mode": "denylist", "terms": _IDENTITY_TERMS},
            "database_query_data": False,
            # A string local named for the user or the email may hold the address.
            "stack_frame_variables": {"mode": "denylist", "terms": ["user", "email"]},
        },
        before_send=drop_sensitive_frame_locals,
        **options,
    )


def drop_sensitive_frame_locals(event, hint):
    """Sentry `before_send`: strip frame locals from events raised while
    serving a sign-in or OAuth server request, or inside the OAuth server's or
    the throttle's code on any route.

    The route is the transaction, which DjangoIntegration names after the
    matched URL route; `event["request"]` is filled only on the WSGI path.
    """
    frames = [
        frame
        for exception in event.get("exception", {}).get("values", [])
        for frame in exception.get("stacktrace", {}).get("frames", [])
    ]
    if (event.get("transaction") or "").startswith(SECRET_ROUTE_PREFIXES) or any(
        (frame.get("module") or "").startswith(
            (OAUTH_SERVER_MODULE_PREFIX, THROTTLE_MODULE)
        )
        for frame in frames
    ):
        for frame in frames:
            frame.pop("vars", None)
    return event
