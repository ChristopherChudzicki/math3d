"""The rule for a graphic's ``color``.

The frontend's copy is ``packages/mathitem-configs/src/readColor.ts``.
``color_cases.json`` tests both, and a frontend spec checks that its color names
are those in ``css_color_names.json``, which this module loads.
"""

import json
import re
from pathlib import Path
from typing import Annotated

from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError

# The type of a refused color's error.
COLOR_ERROR = "color"

CSS_COLOR_NAMES = frozenset(
    json.loads((Path(__file__).parent / "css_color_names.json").read_text())
)
COLOR_MAPS = ("rainbow", "bluered", "temperature")
# The types with a `colorExpr`, which gives a color map its values. This only
# words the refusal: each model's `color` is a `Color` or a `ColorOrMap`.
COLOR_MAP_TYPES = ("EXPLICIT_SURFACE", "EXPLICIT_SURFACE_POLAR", "PARAMETRIC_SURFACE")

# For lowercased text. `re.IGNORECASE` would also match "ſ" as "s", and `\d`
# other scripts' digits.
_HEX = re.compile(r"#(?:[0-9a-f]{3}|[0-9a-f]{6})")
_RGB = re.compile(r"rgb\( *([0-9]{1,3}) *, *([0-9]{1,3}) *, *([0-9]{1,3}) *\)")
_HSL = re.compile(r"hsl\( *([0-9]{1,3}) *, *([0-9]{1,3})% *, *([0-9]{1,3})% *\)")


def is_color(text: str) -> bool:
    """Whether ``text`` is a color any graphic can have. A color map isn't."""
    text = text.lower()
    if text in CSS_COLOR_NAMES or _HEX.fullmatch(text):
        return True
    for pattern, maxima in ((_RGB, (255, 255, 255)), (_HSL, (360, 100, 100))):
        if match := pattern.fullmatch(text):
            return all(int(n) <= m for n, m in zip(match.groups(), maxima, strict=True))
    return False


def _listed(names: tuple[str, ...], conjunction: str) -> str:
    return f"{', '.join(names[:-1])} {conjunction} {names[-1]}"


_NUMERIC = "hex (#3090ff), rgb(48, 144, 255), hsl(212, 100%, 59%)"
_COLORS = f"{_NUMERIC} or a CSS color name"
_COLORS_OR_MAPS = (
    f"{_NUMERIC}, a CSS color name, or a color map: {_listed(COLOR_MAPS, 'or')}"
)
_OPACITY = "Set transparency with `opacity`."


def _refusal(problem: str, colors: str) -> PydanticCustomError:
    return PydanticCustomError(COLOR_ERROR, f"{problem} Use {colors}. {_OPACITY}")


def _color(text: str) -> str:
    if is_color(text):
        return text
    if text in COLOR_MAPS:
        types = _listed(COLOR_MAP_TYPES, "and")
        raise _refusal(f"{text} is a color map, which only {types} take.", _COLORS)
    raise _refusal("Not a color.", _COLORS)


def _color_or_map(text: str) -> str:
    if text in COLOR_MAPS or is_color(text):
        return text
    raise _refusal("Not a color.", _COLORS_OR_MAPS)


Color = Annotated[
    str,
    AfterValidator(_color),
    Field(description=f"A color: {_COLORS}. {_OPACITY}"),
]
ColorOrMap = Annotated[
    str,
    AfterValidator(_color_or_map),
    Field(description=f"A color: {_COLORS_OR_MAPS}. {_OPACITY}"),
]
