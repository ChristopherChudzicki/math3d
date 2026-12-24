"""Counts in Sentry the math fields a scene request was refused for."""

import sentry_sdk
from django.http import HttpRequest

from main.ninja_auth import has_bearer_token
from scenes.schemas.math_items import MATH_GRAMMAR

REFUSED_METRIC = "scene.math_refused"


def count_refused_math(request: HttpRequest, errors: list[dict]) -> None:
    """``errors`` are the entries of a 422's ``detail``. A bearer header, which
    nothing has checked yet, tells the CLI's requests from the editor's, whose
    fields are meant never to be refused."""
    by_token = has_bearer_token(request)
    for error in errors:
        if error["type"] != MATH_GRAMMAR:
            continue
        # (..., "items", 0, "POINT", "properties", "coords")
        loc = error["loc"]
        properties = loc.index("properties")
        sentry_sdk.metrics.count(
            REFUSED_METRIC,
            1,
            attributes={
                "by_token": by_token,
                "item_type": loc[properties - 1],
                "field": ".".join(str(part) for part in loc[properties + 1 :]),
                "reason": error["ctx"]["reason"],
                "offset": error["ctx"]["offset"],
            },
        )
