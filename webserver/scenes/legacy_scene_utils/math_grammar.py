"""The translator's rewrites to the one spelling of math text that MathLive
writes: no idle spaces, ``\\cdot`` for ``*``, fenced parentheses, and a name for
a command the grammar doesn't have. A ``\\text{…}`` is kept as written.

The paren fence (``parens.py``) has fenced each value by now; here it reads a
definition's left side and a function's parameters too.
"""

import re

from scenes.legacy_scene_utils import parens
from scenes.legacy_scene_utils.definitions import map_math
from scenes.legacy_scene_utils.mathquill import ends_in_command
from scenes.math_grammar.check import GRAMMAR_WORDS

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

# An escape such as a row's `\\` is taken whole, so `\\c` holds no command.
_COMMANDS = re.compile(rf"{_TEXT}|\\[^a-zA-Z]|\\(?P<name>[a-zA-Z]+)(?P<space>\ *)")
_JOINS_NAME = re.compile(r"[a-zA-Z0-9.]")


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


def name_commands(latex: str) -> str:
    """``latex`` with each command the grammar doesn't have written as a name:
    ``\\hbar`` as ``hbar``.

    math3d-react read a command as the name without its backslash, so a scene
    could define ``\\hbar`` or ``\\nabla(f, x)``. One the scene doesn't define, as
    ``\\int`` in most, was undefined there and stays so."""
    out = ""
    end = 0
    for match in _COMMANDS.finditer(latex):
        name = match["name"]
        if name is None or name in GRAMMAR_WORDS:
            continue
        out += latex[end : match.start()]
        end = match.end()
        if out.endswith(("_", "^")):
            out += f"{{{name}}}"
            continue
        if ends_in_command(out, len(out)):
            out += " "
        elif _JOINS_NAME.match(out[-1:]):
            out += "\\ "
        out += name
        # With no space, `\hbar2` is one name.
        if match["space"] and _JOINS_NAME.match(latex[end : end + 1]):
            out += "\\ "
    return out + latex[end:]


def rewrite(latex: str) -> str:
    # The stars first: a space before `.*` is beside a command only as `\cdot`.
    # The spaces before the names: none is dropped from `x hbar`, as one is from
    # `x \hbar`.
    return parens.fence(name_commands(strip_spaces(dot_stars(latex))))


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
