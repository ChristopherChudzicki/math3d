import json
from unittest import mock

import pytest
from django.core.cache import cache
from django.db import connection
from django.test import Client, RequestFactory

from authentication.factories import CustomUserFactory
from scenes.factories import SceneFactory
from scenes.throttle import REFUSED_METRIC, client_address

SCENES_URL = "/v1/scenes/"
LEGACY_URL = "/v1/legacy_scenes/"

KIB = 1024
IP = "203.0.113.7"
OTHER_IP = "203.0.113.8"
CLOUDFLARE_IP = "104.16.0.5"
MIDNIGHT = 1_800_057_600
MINUTE = 60
DAY = 24 * 60 * MINUTE


@pytest.fixture
def clock():
    with mock.patch("scenes.throttle.time", return_value=MIDNIGHT) as time:
        yield time


def _post(url=SCENES_URL, *, size=256 * KIB, ip=IP, **headers):
    """Post `size` bytes that fail validation, so an allowed request answers 422."""
    return Client().post(
        url,
        data=b"{" + b" " * (size - 2) + b"}",
        content_type="application/json",
        REMOTE_ADDR=ip,
        headers=headers,
    )


def _statuses(count: int, **kwargs) -> list[int]:
    return [_post(**kwargs).status_code for _ in range(count)]


def _use_up_the_minute() -> None:
    assert _statuses(10) == [422] * 10


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("size", "status", "allowed"),
    [
        pytest.param(2, 422, 29, id="a tiny body costs a little over 1 point"),
        pytest.param(256 * KIB, 422, 10, id="256 KiB costs 3"),
        pytest.param(1024 * KIB, 413, 10, id="a body over the cap costs no more"),
    ],
)
def test_a_minute_allows_30_points(clock, size, status, allowed):
    assert _statuses(allowed + 1, size=size) == [status] * allowed + [429]


@pytest.mark.django_db
def test_the_minute_slides_and_a_refused_request_costs_nothing(clock):
    # Off the minute boundary, so budgets that reset on the clock would fail.
    clock.return_value += 30
    _use_up_the_minute()
    clock.return_value += 45
    response = _post()
    assert response.status_code == 429
    assert response.headers["Retry-After"] == "15"

    clock.return_value += 15
    _use_up_the_minute()


@pytest.mark.django_db
def test_a_day_allows_300_points(sentry_counts, clock):
    for _ in range(9):
        _use_up_the_minute()
        clock.return_value += MINUTE
    _use_up_the_minute()

    # The minute's budget is used up too; the day's refusal lasts longer.
    response = _post()
    assert response.status_code == 429
    assert response.headers["Retry-After"] == str(DAY - 9 * MINUTE)
    [counted] = sentry_counts(REFUSED_METRIC)
    assert counted["limit"] == "day"

    clock.return_value = MIDNIGHT + DAY
    assert _post().status_code == 422


@pytest.mark.django_db
def test_the_cache_keeps_the_history_for_a_day():
    _post()
    with connection.cursor() as cursor:
        cursor.execute("SELECT expires - now() FROM django_cache")
        [[kept]] = cursor.fetchall()
    assert kept.total_seconds() == pytest.approx(DAY, abs=MINUTE)


@pytest.mark.django_db
def test_a_save_deletes_expired_rows_and_no_others():
    cache.set("expired", 1, timeout=-DAY)
    cache.set("a pending sign-in", 1, timeout=MINUTE)
    _post()
    assert len(_stored_keys()) == 2
    assert cache.get("a pending sign-in") == 1


@pytest.mark.django_db
def test_a_refused_body_is_read(clock):
    """gunicorn resets a connection whose body is unread, losing the 429."""
    _use_up_the_minute()
    response = _post()
    assert response.status_code == 429
    assert response.wsgi_request.environ["wsgi.input"].read() == b""


@pytest.mark.django_db
def test_both_endpoints_share_one_budget_per_address(clock):
    _use_up_the_minute()
    assert _post(LEGACY_URL).status_code == 429
    assert _post(LEGACY_URL, ip=OTHER_IP).status_code == 422


@pytest.mark.django_db
def test_only_creating_a_scene_is_limited(clock):
    _use_up_the_minute()
    user = CustomUserFactory.create()
    scene = SceneFactory.create(author=user)
    client = Client(REMOTE_ADDR=IP)
    client.force_login(user)
    assert (
        client.post(SCENES_URL, {}, content_type="application/json").status_code == 429
    )
    url = f"{SCENES_URL}{scene.key}/"
    assert client.get(url).status_code == 200
    patched = client.patch(url, {"title": "t"}, content_type="application/json")
    assert patched.status_code == 200


@pytest.mark.django_db
def test_the_limit_can_be_turned_off(clock, settings):
    settings.DISABLE_SCENE_RATE_LIMIT = True
    assert _statuses(11) == [422] * 11


@pytest.mark.parametrize(
    ("meta", "address"),
    [
        pytest.param(
            {
                "HTTP_X_FORWARDED_FOR": f"{OTHER_IP}, {IP}",
                "HTTP_CF_CONNECTING_IP": OTHER_IP,
            },
            IP,
            id="straight to Heroku, with forged headers",
        ),
        pytest.param(
            {
                "HTTP_X_FORWARDED_FOR": f"{OTHER_IP}, {IP}, {CLOUDFLARE_IP}",
                "HTTP_CF_CONNECTING_IP": IP,
            },
            IP,
            id="through Cloudflare",
        ),
        pytest.param(
            {
                "HTTP_X_FORWARDED_FOR": CLOUDFLARE_IP,
                "HTTP_CF_CONNECTING_IP": "2001:db8:1:2:3:4:5:6",
            },
            "2001:db8:1:2::/64",
            id="IPv6, by its /64",
        ),
        pytest.param(
            {
                "HTTP_X_FORWARDED_FOR": CLOUDFLARE_IP,
                "HTTP_CF_CONNECTING_IP": OTHER_IP,
                "HTTP_CF_WORKER": "example.com",
            },
            "cloudflare-worker",
            id="a Cloudflare Worker, which can forge CF-Connecting-IP",
        ),
    ],
)
def test_client_address(meta, address):
    assert client_address(RequestFactory().post(SCENES_URL, **meta)) == address


def _stored_keys() -> list[str]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT cache_key FROM django_cache")
        return [key for (key,) in cursor.fetchall()]


def _stored_hashes() -> list[str]:
    return [key.rpartition(":")[2] for key in _stored_keys()]


@pytest.mark.django_db
def test_the_stored_key_is_a_hash_keyed_by_the_server_secret(clock, settings):
    _use_up_the_minute()
    [key] = _stored_keys()
    assert IP not in key

    settings.SECRET_KEY = "another secret"  # pragma: allowlist secret
    assert _post().status_code == 422


@pytest.mark.django_db
def test_each_refusal_is_counted_in_sentry(sentry_counts, clock):
    _use_up_the_minute()
    _post(size=1024 * KIB)
    _post(LEGACY_URL, Authorization="Bearer token")

    by_browser, by_token = sentry_counts(REFUSED_METRIC)
    assert (
        by_browser.items()
        >= {
            "limit": "minute",
            "path": SCENES_URL,
            "body_bytes": 1024 * KIB,
            "by_token": False,
        }.items()
    )
    assert (
        by_token.items()
        >= {
            "limit": "minute",
            "path": LEGACY_URL,
            "body_bytes": 256 * KIB,
            "by_token": True,
        }.items()
    )


@pytest.mark.django_db
def test_sentry_can_follow_a_client_within_a_day_only(
    sentry_envelopes, sentry_counts, clock
):
    for ip in [IP, OTHER_IP]:
        _statuses(10, ip=ip)
    for ip in [IP, IP, OTHER_IP]:
        assert _post(ip=ip).status_code == 429
    clock.return_value += DAY
    _use_up_the_minute()
    _post()

    first, again, other, next_day = [
        counted["client"] for counted in sentry_counts(REFUSED_METRIC)
    ]
    assert first == again
    assert len({first, other, next_day}) == 3
    sent = b"".join(envelope.serialize() for envelope in sentry_envelopes)
    assert not any(ip.encode() in sent for ip in [IP, OTHER_IP])
    assert not any(stored.encode() in sent for stored in _stored_hashes())


@pytest.mark.django_db
def test_a_crash_in_the_throttle_reaches_sentry_without_the_client(
    sentry_events, clock
):
    """The stored key is the same every day, so it could follow a person."""
    _post()
    [stored] = _stored_hashes()
    with (
        mock.patch(
            "django.core.cache.backends.db.DatabaseCache.get_many",
            side_effect=RuntimeError,
        ),
        pytest.raises(RuntimeError),
    ):
        _post()

    (event,) = sentry_events
    assert stored not in json.dumps(event)
    assert IP not in json.dumps(event)
