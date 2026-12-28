"""The translator's rewrites to the one spelling of math text that MathLive
writes: no idle spaces, ``\\cdot`` for ``*``, fenced parentheses. A
``\\text{…}`` is kept as written.

The paren fence (``parens.py``) has fenced each value by now; here it reads a
definition's left side and a function's parameters too.
"""

import re

from scenes.legacy_scene_utils import parens
from scenes.legacy_scene_utils.definitions import map_math

# A `\text{…}`, which may hold an escaped brace.
_TEXT = r"(?P<text>\\text\{(?:\\.|[^{}\\])*\})"

# Operators and brackets: `_SPACES` drops a space beside one, with exceptions.
_BESIDE = r"+\-*/=<>,()\[\]{}|:;!?"

_SPACES = re.compile(
    rf"""
    {_TEXT}
    | \\[^a-zA-Z]
    # mathjs reads `2e-` as the start of a number: `2e - 3` keeps its spaces.
    | (?<=[0-9.])[eE]\ *[+\-]\ *
    # Joined, `n! = 2` would read as `n != 2`.
    | (?<=[<>=!])\ +(?==)
    # A letter, digit, `.`, script or `&` after a command keeps one space.
    | (?P<command>\\[a-zA-Z]+)\ +(?![a-zA-Z0-9._^&])
    | (?P<dropped>
        # Joined, `x_ \pi` is one name and `2. /x` the elementwise `2 ./ x`.
        # A `cases` row keeps the spaces MathLive writes: `a & b\\ -c & d`.
        (?<![&_^.])(?<!\\\\)\ +(?=[{_BESIDE}\\])
        | (?<=[{_BESIDE}])\ +(?![_^&])
        | ^\s+ | \s+$
    )
    # Any other run is kept whole, so no run is scanned twice.
    | \s+
    """,
    re.VERBOSE,
)

# A `*` or mathjs's elementwise `.*`, and the letter after it, if one is next.
_STARS = re.compile(rf"{_TEXT}|\.?\*(?=(?P<letter>[a-zA-Z])?)")


def strip_spaces(latex: str) -> str:
    """``latex`` without its spaces beside an operator, bracket, comma or
    command and at either end, but for those ``_SPACES`` keeps."""

    def kept(match: re.Match) -> str:
        if match["dropped"] is not None:
            return ""
        return match["command"] or match.group()

    return _SPACES.sub(kept, latex)


def dot_stars(latex: str) -> str:
    """``latex`` with each ``*`` and ``.*`` written as ``\\cdot``, and the
    space a letter after it needs."""

    def dotted(match: re.Match) -> str:
        if match["text"]:
            return match["text"]
        return "\\cdot " if match["letter"] else "\\cdot"

    return _STARS.sub(dotted, latex)


def rewrite(latex: str) -> str:
    # The stars first: a space before `.*` is beside a command only as `\cdot`.
    return parens.fence(strip_spaces(dot_stars(latex)))


def rewrite_scene(items: list[dict]) -> list[dict]:
    """``items``, a translated scene's, with each math value, definition's left
    side and function parameter rewritten."""
    return [
        {
            **item,
            "properties": map_math(
                item["properties"],
                lambda _key, latex, _params: rewrite(latex),
                lhs=True,
            ),
        }
        for item in items
    ]
