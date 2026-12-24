"""What the API answers for a scene with math outside the grammar."""

from collections.abc import Iterator
from itertools import islice

import sentry_sdk
from ninja.errors import ValidationError

from scenes.math_grammar import check_grammar, math_texts
from scenes.math_grammar.check import MAX_DEPTH, MAX_LENGTH, Refusal

MATH_GRAMMAR = "math_grammar"
REFUSED_METRIC = "scene.math_refused"

# A request can hold tens of thousands of one-character fields, each an entry
# in the answer and a count sent to Sentry.
MAX_LISTED = 20

_MESSAGES = {
    "grammar": "Not in the grammar for stored math: reading stops at index {offset}.",
    # Never sent: `MathText` refuses such text while the payload is parsed.
    "non-ascii": "Math text must be ASCII; index {offset} is not.",
    "length": f"Math can't be longer than {MAX_LENGTH} characters.",
    "depth": f"Math can't nest more than {MAX_DEPTH} deep; index {{offset}} does.",
}


def _outside(items: list[dict]) -> Iterator[tuple[int, dict, str, Refusal]]:
    for index, item in enumerate(items):
        for field, text in math_texts(item["properties"]):
            if refusal := check_grammar(text):
                yield index, item, field, refusal


def refuse_math_outside_grammar(items: list[dict], *, by_token: bool) -> None:
    """Raises a 422 that names the first math texts of ``items`` outside the
    grammar, and counts each in Sentry. ``by_token`` tells the CLI's requests
    from the editor's, whose fields are meant never to be refused.

    Nothing here limits how much math is read: DATA_UPLOAD_MAX_MEMORY_SIZE does.
    """
    errors = []
    for index, item, field, refusal in islice(_outside(items), MAX_LISTED):
        sentry_sdk.metrics.count(
            REFUSED_METRIC,
            1,
            attributes={
                "by_token": by_token,
                "item_type": item["type"],
                "field": field,
                "reason": refusal.reason,
                "offset": refusal.offset,
            },
        )
        path = [int(part) if part.isdigit() else part for part in field.split(".")]
        errors.append(
            {
                "type": MATH_GRAMMAR,
                # As pydantic places an error in an item: under its type.
                "loc": [
                    "body",
                    "payload",
                    "items",
                    index,
                    item["type"],
                    "properties",
                    *path,
                ],
                "msg": _MESSAGES[refusal.reason].format(offset=refusal.offset),
                "ctx": {
                    "itemId": item["id"],
                    "field": field,
                    "reason": refusal.reason,
                    "offset": refusal.offset,
                },
            }
        )
    if errors:
        raise ValidationError(errors)
