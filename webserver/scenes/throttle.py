"""Limits how fast one client can create scenes."""

from ipaddress import ip_address, ip_network
from time import time

import sentry_sdk
from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.http import HttpRequest
from django.utils.crypto import salted_hmac
from ninja.throttling import BaseThrottle

from main.ninja_auth import has_bearer_token

REFUSED_METRIC = "scene.creation_throttled"

MINUTE = 60
DAY = 24 * 60 * MINUTE


def client_address(request: HttpRequest) -> str:
    """The address to count a request against, which its sender can't choose."""
    # Heroku appends the address that connected to it; a caller can forge the
    # ones before it. Proxying the API through Cloudflare would make this
    # Cloudflare's address, shared by everyone.
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
    address = ip_address(forwarded or request.META["REMOTE_ADDR"])
    if address.version == 6:
        # One subscriber usually holds a whole /64.
        return str(ip_network((address, 64), strict=False))
    return str(address)


def _keyed_hash(purpose: str, address: str) -> str:
    """Keyed, because a plain hash of an IPv4 address can be reversed by trying
    them all."""
    return salted_hmac(
        f"scenes.throttle.{purpose}", address, algorithm="sha256"
    ).hexdigest()


def _delete_expired_rows() -> None:
    """Django deletes an expired row only when its key is read again or the table
    is full, and each of the throttle's rows holds the times of one address's
    saves."""
    with connection.cursor() as cursor:
        cursor.execute("DELETE FROM django_cache WHERE expires < now()")


class SceneCreationThrottle(BaseThrottle):
    """A budget of points per client address, by the minute and by the day.

    A request costs

        1 + body bytes / SCENE_RATE_LIMIT_BYTES_PER_POINT

    points, not rounded. Bytes past DATA_UPLOAD_MAX_MEMORY_SIZE are free, since
    a larger body is refused unread. Without the fixed 1 point, tiny saves would
    be almost free. At the default settings (30 points a minute, 300 a day and
    128 KiB per point):

    - 5 KB costs 1.04 points: 28 saves a minute, 288 a day
    - 128 KiB costs 2: 15 a minute, 150 a day
    - 256 KiB costs 3: 10 a minute, 100 a day

    One throttle for both windows: ninja asks every throttle on a route even
    after one refuses, so two would charge the day for the minute's refusals.
    """

    _wait = 0.0

    def allow_request(self, request: HttpRequest) -> bool:
        if settings.DISABLE_SCENE_RATE_LIMIT:
            return True
        now = time()
        address = client_address(request)
        body_bytes = int(request.headers.get("Content-Length") or 0)
        max_bytes = settings.DATA_UPLOAD_MAX_MEMORY_SIZE
        cost = (
            1 + min(body_bytes, max_bytes) / settings.SCENE_RATE_LIMIT_BYTES_PER_POINT
        )

        key = f"scene_creation:{_keyed_hash('budget', address)}"
        history = [entry for entry in cache.get(key, []) if entry[0] > now - DAY]
        # The day comes first: when both budgets are used up, its wait is usually
        # the longer.
        for limit, window, budget in [
            ("day", DAY, settings.SCENE_RATE_LIMIT_POINTS_PER_DAY),
            ("minute", MINUTE, settings.SCENE_RATE_LIMIT_POINTS_PER_MINUTE),
        ]:
            recent = [(then, spent) for then, spent in history if then > now - window]
            if sum(spent for _, spent in recent) + cost <= budget:
                continue
            # When the oldest save expires. A larger save than that one may have
            # to wait longer.
            self._wait = recent[0][0] + window - now
            sentry_sdk.metrics.count(
                REFUSED_METRIC,
                1,
                attributes={
                    "limit": limit,
                    "path": request.path,
                    "body_bytes": body_bytes,
                    "by_token": has_bearer_token(request),
                    # Changes every day, so it can't follow anyone from one to
                    # the next.
                    "client": _keyed_hash(f"sentry.{now // DAY}", address),
                },
            )
            if body_bytes <= max_bytes:
                # Read it: gunicorn resets a connection with more than 64 KiB of
                # body unread, and the client may never see the 429.
                _ = request.body
            return False

        cache.set(key, [*history, (now, cost)], DAY)
        _delete_expired_rows()
        return True

    def wait(self) -> float:
        return self._wait


scene_creation_throttle = SceneCreationThrottle()
