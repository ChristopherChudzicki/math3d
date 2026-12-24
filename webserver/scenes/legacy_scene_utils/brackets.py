"""Write each plain ``[…]`` in math text as ``\\left[…\\right]``.

MathLive pairs a retyped ``[`` with a ``\\right]`` but not with a plain ``]``,
so deleting and retyping the ``[`` of a plain ``[…]`` leaves a stray ``]`` and an
error in the field. The grammar for stored math (ADR 0014) refuses the plain
form.

Kept as written: a root's index, as in ``\\sqrt[3]{x}``; a row gap in a
``cases`` or ``array``, as in ``\\\\[4pt]``; a ``[`` closed by another bracket or
a ``\\right``, as in ``[a)``; and text with unbalanced brackets.
"""

import re

from scenes.legacy_scene_utils.definitions import map_math
from scenes.legacy_scene_utils.latex_tokens import SPACE, Group, Node, fold, text

# A row gap's dimension: `[4pt]`.
_ROW_GAP = re.compile(r"\[\s*-?[\d.]+\s*[a-z]{2}\s*\]")


def _render(nodes: list[Node]) -> str:
    out: list[str] = []
    # The last node that isn't a space: `\sqrt [3]` is still an index, and
    # `\\ [4pt]` still a row gap.
    before: Node | None = None
    for node in nodes:
        if (
            isinstance(node, Group)
            and node.open == "["
            and node.text.endswith("]")
            and not node.text.endswith(("\\right]", "\\right\\]"))
            and before != "\\sqrt"
            and not (before == "\\\\" and _ROW_GAP.fullmatch(node.text))
        ):
            out.append(f"\\left[{node.text[1:-1]}\\right]")
        else:
            out.append(text([node]))
        if isinstance(node, Group) or SPACE.sub("", node):
            before = node
    return "".join(out)


def fence(latex: str) -> str:
    """``latex`` with each plain ``[…]`` fenced; unchanged if its brackets are
    unbalanced."""
    fenced = fold(latex, _render)
    return latex if fenced is None else fenced


def fence_properties(properties: dict) -> dict:
    """``properties``, a stored item's, with each math value fenced."""
    return map_math(properties, lambda _key, latex, _params: fence(latex))
