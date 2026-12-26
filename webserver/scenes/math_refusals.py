"""Counts in Sentry the math fields a scene request was refused for."""

import re

import sentry_sdk
from django.http import HttpRequest

from main.ninja_auth import has_bearer_token
from scenes.math_grammar.check import GRAMMAR_WORDS
from scenes.schemas.math_items import EXCERPT_REACH, MATH_GRAMMAR

REFUSED_METRIC = "scene.math_refused"

_TOKEN = re.compile(r"(\\(?:begin|end)\{[a-zA-Z]+\*?\})|\\[a-zA-Z]+|.", re.DOTALL)


def _masked(excerpt: str, failure: int) -> str:
    """``excerpt`` with each letter as "a" and each digit as "0": a scene can
    hold text that was never math. Kept: the grammar's own commands, the
    command or character at ``failure``, and the names of environments. The
    editor's counter masks the same way (`countGrammarBreach.ts`)."""

    def mask(token: re.Match) -> str:
        text = token.group()
        if token.group(1) or token.start() == failure or text[1:] in GRAMMAR_WORDS:
            return text
        return "".join(
            "a" if c.isalpha() else "0" if c.isnumeric() else c for c in text
        )

    return _TOKEN.sub(mask, excerpt)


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
        offset = error["ctx"]["offset"]
        sentry_sdk.metrics.count(
            REFUSED_METRIC,
            1,
            attributes={
                "by_token": by_token,
                "item_type": loc[properties - 1],
                "field": ".".join(str(part) for part in loc[properties + 1 :]),
                "reason": error["ctx"]["reason"],
                "offset": offset,
                # The excerpt starts at most EXCERPT_REACH before the offset.
                "excerpt": _masked(error["ctx"]["excerpt"], min(offset, EXCERPT_REACH)),
            },
        )
