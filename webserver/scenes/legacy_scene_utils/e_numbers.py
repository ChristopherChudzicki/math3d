"""Rewrites a number stored with an exponent, ``2.85e-8``, without one. ``e`` is
also Euler's number, so ``1e-7`` could be read as e - 7.

Up to an exponent of 8, positive or negative, it becomes a plain decimal,
``0.0000000285``. Past it, a power of ten, ``1.5\\cdot10^{-11}``, unless rounding in
the multiplication would change the last digit, or it could be read differently
where it stands.
"""

import math
import re
from decimal import Decimal
from typing import Literal

from scenes.legacy_scene_utils.definitions import map_math

# `plain` never writes a power: a slider's field rounds its value to two
# decimals only if it is a plain number. `camera` is plain too, and rounds each
# number written with an exponent to six significant digits, as the app does
# when the camera moves.
type Style = Literal["math", "plain", "camera"]

# Possessive, so a long run of digits isn't scanned again from each digit.
_MANTISSA = r"(?:\d++\.?\d*+|\.\d++)"

_TOKEN = re.compile(
    rf"""
    (?P<number>
        {_MANTISSA}[eE]
        # The parser shows `2e+1`, with one digit, as an error, since it could be
        # a number or a sum. It reads `2e+10` as a number.
        (?!\+\d(?!\d))
        [+-]?\d++
        # In `2e5e-3`, the decimal 200000 would join the `e-3`.
        (?!\.?[eE][+\-.\d])
    )
    # Any other number is left alone, whole.
    | {_MANTISSA}(?:[eE][+-]?\d++)?
    | (?P<space>\s+|\\\ )
    # These keep their digits: `\frac12e5` is a half times `e5`, not `12e5`.
    | \\frac\d\d | \\sqrt\d | [_^]\w
    | \\text\{{[^{{}}]*\}} | _\{{[^{{}}]*\}}
    | \\[a-zA-Z]+ | \\.
    # A name, such as `r1E1`.
    | [a-zA-Z][a-zA-Z0-9]*
    | .
    """,
    re.VERBOSE | re.DOTALL,
)

# What a term can follow; "" is the start of the text.
_TERM_START = frozenset({"", "(", "[", "{", "\\lbrack", ",", "+", "-", "<", ">", "="})

_NEXT = re.compile(
    r"""
    (?:\s|\\\ )*
    (?:
        (?P<term_end>$|[+\-,)\]}<>=]|\\right|\\rbrack)
        | (?P<raised>\^)
        | (?P<divided>/|\\div|\\%)
    )?
    """,
    re.VERBOSE,
)


def _written(number: str, style: Style, before: str, after: str | None) -> str:
    """``number`` without its exponent. ``before`` is the token before it: ``-`` in
    ``a-1.5E-11``, but ``/`` in ``1/-2e-9``, where the minus is the number's own
    sign. ``after`` is the group of ``_NEXT`` that follows it."""
    value = float(number)
    # Too large for a float: written out, `1e1000000000` would fill the memory.
    # And `int` refuses an exponent of thousands of digits.
    if math.isinf(value) or len(number) > 1000:
        return number
    # Zero, or too small for a float, such as `1e-1000000000`.
    if value == 0:
        return "0"
    if style == "camera":
        number = re.sub(r"0+e", "e", f"{value:.5e}")
        value = float(number)
    mantissa, _, exponent = number.lower().partition("e")
    mantissa = mantissa.rstrip(".")
    power = int(exponent)
    if (
        style != "math"
        or abs(power) <= 8
        or float(mantissa) * float(f"1e{power}") != value
        # mathjs reads `1/2x` as `(1/2)x`, but `1/(2)x` as `1/(2x)`, so a number
        # beside a division stays one. After a name, parentheses make a call.
        or (before not in _TERM_START and before != "\\cdot")
        or after == "divided"
    ):
        return format(Decimal(f"{mantissa}e{power}"), "f")
    ten = f"10^{{{power}}}"
    one = float(mantissa) == 1
    product = ten if one else f"{mantissa}\\cdot{ten}"
    # As a factor it needs parentheses: `x\cdot2\cdot10^{9}` multiplies in another
    # order, which can change the last digit.
    term = before in _TERM_START and after == "term_end"
    if after == "raised" or not (one or term):
        return f"\\left({product}\\right)"
    return product


def rewrite(latex: str, style: Style = "math") -> str:
    """``latex`` with each number in it written without an exponent."""
    out = []
    before = ""
    for match in _TOKEN.finditer(latex):
        token = match.group()
        if match["number"]:
            after = _NEXT.match(latex, match.end())
            token = _written(token, style, before, after and after.lastgroup)
        out.append(token)
        # The number's own sign, as in `1/-2e-9`.
        sign = token in ("+", "-") and before in ("/", "\\div", "\\%", "\\cdot")
        if not match["space"] and not sign:
            before = token
    return "".join(out)


def style_of(item_type: str, key: str) -> Style:
    if item_type == "CAMERA":
        return "camera"
    if item_type == "VARIABLE_SLIDER" and key == "value":
        return "plain"
    return "math"


def _rewrite_item(item: dict) -> dict:
    def apply(key: str, latex: str, _params) -> str:
        return rewrite(latex, style_of(item["type"], key))

    return {**item, "properties": map_math(item["properties"], apply)}


def rewrite_scene(items: list[dict]) -> list[dict]:
    """``items``, a translated scene's, with each number in its math written
    without an exponent."""
    return [_rewrite_item(item) for item in items]
