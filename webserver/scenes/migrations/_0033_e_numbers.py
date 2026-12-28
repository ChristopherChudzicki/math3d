"""A frozen copy of scenes/legacy_scene_utils/e_numbers.py as of migration 0033,
so later edits there don't change what 0033 does. `NOT_MATH` is 0029's frozen
copy. Django skips migration modules starting with `_`.
"""

import math
import re
from decimal import Decimal
from typing import Literal

from scenes.migrations._0029_brackets import NOT_MATH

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


def _style(item_type: str, key: str) -> Style:
    if item_type == "CAMERA":
        return "camera"
    if item_type == "VARIABLE_SLIDER" and key == "value":
        return "plain"
    return "math"


def _rewrite_value(value, style: Style):
    if isinstance(value, str):
        return rewrite(value, style)
    if not isinstance(value, dict):
        return value
    kind = value.get("type")
    if kind == "expr":
        return {**value, "expr": rewrite(value["expr"], style)}
    if kind in ("assignment", "function"):
        return {**value, "rhs": rewrite(value["rhs"], style)}
    if kind == "array":
        items = [_rewrite_value(item, style) for item in value["items"]]
        return {**value, "items": items}
    return value


def rewrite_item(item: dict) -> dict:
    """``item``, a stored one, with each number in its math written without an
    exponent. Plain-text properties are left alone."""
    return {
        **item,
        "properties": {
            key: value
            if key in NOT_MATH
            else _rewrite_value(value, _style(item["type"], key))
            for key, value in item["properties"].items()
        },
    }
