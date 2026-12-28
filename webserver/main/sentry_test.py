import json
import logging
from unittest import mock

import pytest
import sentry_sdk
from django.core.cache import caches
from django.core.handlers.wsgi import WSGIHandler
from django.core.signals import request_finished, request_started
from django.db import close_old_connections
from django.http import Http404
from django.test import Client, RequestFactory

from authentication.factories import CustomUserFactory, issue_access_token

IP = "203.0.113.7"


def _serve(path: str, **extra) -> None:
    """Serve a GET through WSGIHandler, as gunicorn does. Sentry reads headers
    and opens the request span in its WSGI wrapper, which the test client skips.
    """
    environ = RequestFactory().get(path, **extra).environ
    # As the test client does, keep the handler from closing the test's
    # database connection.
    request_started.disconnect(close_old_connections)
    request_finished.disconnect(close_old_connections)
    try:
        WSGIHandler()(environ, lambda *args: lambda data: None)
    finally:
        request_started.connect(close_old_connections)
        request_finished.connect(close_old_connections)


def _frames(event: dict) -> list[dict]:
    return [
        frame
        for exception in event["exception"]["values"]
        for frame in exception["stacktrace"]["frames"]
    ]


@pytest.mark.django_db
def test_a_crash_during_sign_in_reaches_sentry_without_frame_locals(sentry_events):
    """allauth's callback frames hold the client secret and the user's tokens."""
    with (
        mock.patch(
            "allauth.headless.base.views.ConfigView.get", side_effect=RuntimeError
        ),
        pytest.raises(RuntimeError),
    ):
        Client().get("/_allauth/browser/v1/config")

    (event,) = sentry_events
    assert _frames(event)
    assert not any("vars" in frame for frame in _frames(event))


@pytest.mark.django_db
def test_a_crash_in_the_oauth_server_reaches_sentry_without_frame_locals(
    sentry_events,
):
    """Its frames hold the CLI's refresh token or device code."""
    with (
        mock.patch("allauth.idp.oidc.views.TokenView.post", side_effect=RuntimeError),
        pytest.raises(RuntimeError),
    ):
        Client().post("/identity/o/api/token")

    (event,) = sentry_events
    assert _frames(event)
    assert not any("vars" in frame for frame in _frames(event))


@pytest.mark.django_db
def test_a_crash_while_checking_a_bearer_token_keeps_the_token_out(sentry_events):
    """On a scene route, as when the database is down for the token's lookup."""
    token = issue_access_token(CustomUserFactory.create())
    with (
        mock.patch(
            "allauth.idp.oidc.models.TokenQuerySet.first", side_effect=RuntimeError
        ),
        pytest.raises(RuntimeError),
    ):
        Client().patch(
            "/v1/scenes/abc/",
            {"title": "t"},
            content_type="application/json",
            headers={"Authorization": f"Bearer {token}"},
        )

    (event,) = sentry_events
    assert any(frame["function"] == "lookup" for frame in _frames(event))
    assert token not in json.dumps(event)


@pytest.mark.django_db
def test_other_crashes_keep_their_frame_locals(sentry_events):
    with (
        mock.patch("scenes.api.get_object_or_404", side_effect=RuntimeError),
        pytest.raises(RuntimeError),
    ):
        Client().get("/v1/scenes/abc/")

    (event,) = sentry_events
    assert any("vars" in frame for frame in _frames(event))


@pytest.mark.django_db
def test_a_crash_event_carries_no_identity_or_secrets(sentry_events):
    def crash(*args, **kwargs):
        api_token = "t0k3n"  # noqa: F841 — a local that must not leave
        raise RuntimeError

    client = Client()
    client.force_login(CustomUserFactory.create())
    with (
        mock.patch("scenes.api.get_object_or_404", side_effect=crash),
        pytest.raises(RuntimeError),
    ):
        client.patch("/v1/scenes/abc/", {"title": "t"}, content_type="application/json")

    (event,) = sentry_events
    assert "user" not in event
    assert "cookies" not in event["request"]
    assert "data" not in event["request"]
    (crash_frame,) = [f for f in _frames(event) if f["function"] == "crash"]
    assert "t0k3n" not in crash_frame["vars"]["api_token"]
    # allauth looks users up by email.
    assert not any(
        "db.params" in b.get("data", {}) for b in event["breadcrumbs"]["values"]
    )


@pytest.mark.django_db
def test_a_crash_event_carries_no_user_email(sentry_events):
    user = CustomUserFactory.create()
    client = Client()
    client.force_login(user)
    with (
        mock.patch("authentication.api.logout", side_effect=RuntimeError),
        pytest.raises(RuntimeError),
    ):
        client.delete("/v1/me/")

    (event,) = sentry_events
    assert any(f["function"] == "delete_me" for f in _frames(event))
    assert user.email not in json.dumps(event)


@pytest.mark.django_db
def test_a_crash_event_names_no_client_ip(sentry_events):
    with mock.patch("scenes.api.get_object_or_404", side_effect=RuntimeError):
        _serve(
            "/v1/scenes/abc/",
            REMOTE_ADDR=IP,
            HTTP_X_FORWARDED_FOR=IP,
            HTTP_X_REAL_IP=IP,
        )

    (event,) = sentry_events
    assert event["exception"]["values"][-1]["type"] == "RuntimeError"
    assert IP not in json.dumps(event)


@pytest.mark.django_db
def test_cache_keys_stay_out_of_traces(sentry_envelopes):
    """allauth's rate limits put the client's IP in theirs."""

    # Sentry instruments a cache connection when it is created, and in
    # production every connection is created after init.
    cache = caches.create_connection("default")

    def throttled_lookup(*args, **kwargs):
        cache.get(f"throttle_anon_{IP}")
        raise Http404

    with mock.patch("scenes.api.get_object_or_404", side_effect=throttled_lookup):
        _serve("/v1/scenes/abc/")
    sentry_sdk.flush()

    # Spans were sent, so the absences below mean something.
    assert any(item.type == "span" for env in sentry_envelopes for item in env.items)
    assert not any(envelope.get_event() for envelope in sentry_envelopes)
    assert not any(IP.encode() in envelope.serialize() for envelope in sentry_envelopes)


def test_logged_errors_reach_sentry_and_warnings_do_not(sentry_events):
    logger = logging.getLogger(__name__)
    logger.warning("a warning")
    logger.error("an error")

    (event,) = sentry_events
    assert event["logentry"]["message"] == "an error"
