"""Remove definitions from math text that holds a value, keeping the value.

math3d-react evaluated a definition in a value to its value: ``z = x^2`` as a
surface's body, ``f(t = 0)`` as ``f(0)`` and ``[x = 1, y = 2, z = 3]`` as a
point. math3d-next rejects a definition in a value, so ``z = x^2`` becomes
``x^2``, ``f(t = 0)`` becomes ``f(0)`` and the point becomes ``[1, 2, 3]``.

A definition is a name, or a name and a parenthesized group, then ``=``, at the
start of the text, of a bracket's contents, or of a piece between ``,`` or
``;``. A subscript's braces are not a bracket. If the text reads a definition's
name elsewhere, as ``r`` in ``(r=\\sqrt{x})^2 r``, the whole text is left as
written: removing the definition would leave that name undefined. A parameter of
the function the text is the body of is removed anyway. Text with unbalanced
brackets is left as it is.
"""

import re
from collections.abc import Callable, Collection

from scenes.legacy_scene_utils.latex_tokens import (
    SPACE,
    Group,
    Node,
    fold,
    is_lone_equals,
    text,
    trim,
)
from scenes.legacy_scene_utils.symbols import symbol_text

# A name: a letter as mathjs reads one (Latin, Greek, letter-like symbols) or a
# LaTeX command such as `\theta`, then letters or digits, then an optional
# subscript. latex_tokens.NAME takes ASCII letters only.
_LETTER = r"(?:[A-Za-zÀ-ʯͰ-Ͽ℀-⅏]|\\[A-Za-z]+)"
_NAME = re.compile(rf"{_LETTER}(?:{_LETTER}|\d)*(?:_\{{[^{{}}]*\}}|_(?:{_LETTER}|\d))?")
_PARAMS_OPEN = frozenset({"\\left(", "("})

# Properties whose text is not math.
NOT_MATH = frozenset({"description", "color", "label", "axis", "axes", "playback"})


def is_math(key: str, value: object) -> bool:
    """Whether ``value``, a legacy item's property ``key``, is math text."""
    return isinstance(value, str) and key not in NOT_MATH and key != "type"


def _definiendum(nodes: list[Node]) -> str | None:
    """The name ``nodes`` defines, if they are a name or ``name(…)``, give or
    take spaces."""
    nodes = trim(nodes)
    if _NAME.fullmatch(text(nodes)):
        return text(nodes)
    if nodes and isinstance(nodes[-1], Group) and nodes[-1].open in _PARAMS_OPEN:
        name = text(trim(nodes[:-1]))
        return name if _NAME.fullmatch(name) else None
    return None


def _symbol(latex: str) -> str:
    return symbol_text(latex).strip()


def _reads(latex: str, name: str) -> int:
    """How many times ``latex`` reads the symbol ``name``, not counting where it
    defines it, spelled as the parser reads it: ``x_{1}`` and ``x_1`` are one
    symbol."""
    symbols = symbol_text(latex)
    written = re.findall(r"[^\W\d][\w$]*", symbols).count(_symbol(name))
    # `name =` or `name(…) =`; symbol_text writes `\left(` as ` left(`.
    definition = (
        rf"(?<!\w){re.escape(_symbol(name))}\s*(?:(?:left)?\([^()]*\))?\s*=(?!=)"
    )
    defined = re.findall(definition, symbols)
    return written - len(defined)


def params_of(lhs: str) -> list[str]:
    """The parameters of a definition's left side, such as ``f(t)``."""
    match = re.search(r"\((.*)\)", lhs.replace("\\left(", "(").replace("\\right)", ")"))
    return match[1].split(",") if match else []


def _leading_spaces(nodes: list[Node]) -> int:
    count = 0
    while count < len(nodes) and not SPACE.sub("", text(nodes[count : count + 1])):
        count += 1
    return count


class _Stays(Exception):
    """A definition must stay, so the text is left as written."""


def _drop_definitions(
    piece: list[Node], latex: str, params: Collection[str], removed: list[str]
) -> list[Node]:
    """``piece`` without the definitions it starts with; raises ``_Stays`` at
    one whose name ``latex`` reads elsewhere. The spaces before a definition
    stay; those after its ``=`` go."""
    while True:
        equals = next((i for i in range(len(piece)) if is_lone_equals(piece, i)), None)
        if equals is None:
            return piece
        name = _definiendum(piece[:equals])
        if name is None:
            return piece
        is_param = _symbol(name) in {_symbol(p) for p in params}
        if not is_param and _reads(latex, name) > 0:
            raise _Stays
        removed.append(SPACE.sub("", text(piece[: equals + 1])))
        value = piece[equals + 1 :]
        piece = piece[: _leading_spaces(piece)] + value[_leading_spaces(value) :]


def rewrite(latex: str, params: Collection[str] = ()) -> tuple[str, list[str]]:
    """``latex`` without its definitions, and the definitions removed, such as
    ``z =``. ``params`` are the parameters of the function ``latex`` is the
    body of."""
    if "=" not in latex:
        return latex, []
    removed: list[str] = []

    def render(nodes: list[Node]) -> str:
        """``nodes`` with definitions removed from each piece between ``,`` or
        ``;``. The appended ``,`` ends the last piece."""
        out: list[str] = []
        start = 0
        for i, node in enumerate(nodes + [","]):
            if node in (",", ";"):
                piece = _drop_definitions(nodes[start:i], latex, params, removed)
                out.append(text(piece))
                if i < len(nodes):
                    out.append(node)
                start = i + 1
        return "".join(out)

    try:
        rewritten = fold(latex, render, subscripts=True)
    except _Stays:
        return latex, []
    return (latex, []) if rewritten is None else (rewritten, removed)


def definition_params(value: dict) -> list[str]:
    """The parameters of ``value``, a stored definition or item function."""
    return value.get("params") or params_of(value.get("lhs", ""))


def map_math(
    properties: dict,
    apply: Callable[[str, str, Collection[str]], str],
    *,
    lhs: bool = False,
    item_function_params: bool = False,
) -> dict:
    """``properties``, a stored item's, with ``apply(key, latex, params)``
    applied to each math string; ``params`` are those of the definition the
    text is in, or with ``item_function_params``, only of an item function.
    Plain-text properties are left alone, and so are a definition's ``lhs``
    and an item function's ``params`` unless ``lhs=True``."""

    def walk(key: str, value):
        if isinstance(value, str):
            return apply(key, value, ())
        if not isinstance(value, dict):
            return value
        kind = value.get("type")
        if kind == "expr":
            return {**value, "expr": apply(key, value["expr"], ())}
        if kind in ("assignment", "function"):
            skip = item_function_params and kind == "assignment"
            params = [] if skip else definition_params(value)
            out = {**value, "rhs": apply(key, value["rhs"], params)}
            if lhs and kind == "assignment":
                out["lhs"] = apply(key, value["lhs"], params)
            if lhs and kind == "function":
                out["params"] = [apply(key, p, params) for p in params]
            return out
        if kind == "array":
            return {**value, "items": [walk(key, item) for item in value["items"]]}
        return value

    return {
        key: value if key in NOT_MATH else walk(key, value)
        for key, value in properties.items()
    }


def rewrite_properties(properties: dict) -> tuple[dict, list[tuple[str, str]]]:
    """``properties``, a stored item's, with each definition in a math value
    removed, and the ``(key, definition)`` pairs removed."""
    removed: list[tuple[str, str]] = []

    def remove(key: str, latex: str, params: Collection[str]) -> str:
        rewritten, found = rewrite(latex, params)
        removed.extend((key, definition) for definition in found)
        return rewritten

    return map_math(properties, remove), removed
