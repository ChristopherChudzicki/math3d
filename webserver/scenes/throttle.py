"""Limits how fast one client can create scenes."""

from ipaddress import ip_address, ip_network
from time import time

import sentry_sdk
from django.conf import settings
from django.core.cache import cache
from django.http import HttpRequest
from django.utils.crypto import salted_hmac
from ninja.throttling import BaseThrottle

from main.ninja_auth import has_bearer_token

REFUSED_METRIC = "scene.creation_throttled"

MINUTE = 60
DAY = 24 * 60 * MINUTE

# A request costs 1 point, plus 1 for each BYTES_PER_POINT of its body.
BYTES_PER_POINT = 128 * 1024
POINTS_PER_MINUTE = 30
POINTS_PER_DAY = 300

# https://www.cloudflare.com/ips/
CLOUDFLARE_NETWORKS = [
    ip_network(network)
    for network in [
        "173.245.48.0/20",
        "103.21.244.0/22",
        "103.22.200.0/22",
        "103.31.4.0/22",
        "141.101.64.0/18",
        "108.162.192.0/18",
        "190.93.240.0/20",
        "188.114.96.0/20",
        "197.234.240.0/22",
        "198.41.128.0/17",
        "162.158.0.0/15",
        "104.16.0.0/13",
        "104.24.0.0/14",
        "172.64.0.0/13",
        "131.0.72.0/22",
        "2400:cb00::/32",
        "2606:4700::/32",
        "2803:f800::/32",
        "2405:b500::/32",
        "2405:8100::/32",
        "2a06:98c0::/29",
        "2c0f:f248::/32",
    ]
]


def client_address(request: HttpRequest) -> str:
    """The address to count a request against, which its sender can't choose."""
    # Heroku appends the address that connected to it; a caller can forge the
    # ones before it.
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
    address = ip_address(forwarded or request.META["REMOTE_ADDR"])
    if any(address in network for network in CLOUDFLARE_NETWORKS):
        # Anyone's Worker can call Heroku from these addresses with a
        # CF-Connecting-IP it made up, so all Workers share one budget.
        # Cloudflare adds CF-Worker to every fetch() a Worker makes.
        if "CF-Worker" in request.headers:
            return "cloudflare-worker"
        address = ip_address(request.headers.get("CF-Connecting-IP", str(address)))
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


def _seconds_until_affordable(
    history: list[tuple[float, float]],
    cost: float,
    now: float,
    window: int,
    budget: int,
) -> float:
    """0 if `cost` fits the budget now. `history` holds (time, cost), oldest first."""
    recent = [(then, spent) for then, spent in history if then > now - window]
    excess = sum(spent for _, spent in recent) + cost - budget
    wait = 0.0
    for then, spent in recent:
        if excess <= 0:
            break
        excess -= spent
        wait = then + window - now
    return wait


class SceneCreationThrottle(BaseThrottle):
    """A budget of points per client address, by the minute and by the day.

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
        # Past the cap the body is refused unread.
        costly_bytes = min(body_bytes, settings.DATA_UPLOAD_MAX_MEMORY_SIZE)
        cost = 1 + costly_bytes / BYTES_PER_POINT

        key = f"scene_creation:{_keyed_hash('budget', address)}"
        history = [entry for entry in cache.get(key, []) if entry[0] > now - DAY]
        day_wait = _seconds_until_affordable(history, cost, now, DAY, POINTS_PER_DAY)
        minute_wait = _seconds_until_affordable(
            history, cost, now, MINUTE, POINTS_PER_MINUTE
        )
        self._wait = max(day_wait, minute_wait)
        if not self._wait:
            cache.set(key, [*history, (now, cost)], DAY)
            return True

        sentry_sdk.metrics.count(
            REFUSED_METRIC,
            1,
            attributes={
                "limit": "day" if day_wait else "minute",
                "path": request.path,
                "body_bytes": body_bytes,
                "by_token": has_bearer_token(request),
                # Changes every day, so it can't follow anyone from one to the next.
                "client": _keyed_hash(f"sentry.{now // DAY}", address),
            },
        )
        return False

    def wait(self) -> float:
        return self._wait


scene_creation_throttle = SceneCreationThrottle()
