"""Rewrite subscripts and exponents that MathLive changes on edit, each to a form
the parser reads the same.

- A second subscript joins the first, and a third nests in the second:
  ``x_{a}_b`` becomes ``x_{a_{b}}``, the form MathLive writes. On edit MathLive
  stores ``x_{a}_b`` as ``x_{ab}``; the parser reads ``x_{a}_b`` and
  ``x_{a_{b}}`` alike, as the name ``x_a_b``.
- A second exponent joins the first, and a third nests in the second, each part
  in parentheses: ``e^{-a}^2`` becomes ``e^{\\left(-a\\right)^{2}}``. Exponents
  join only at the end of their group or before one of ``_LOOSER_THAN_POWER``;
  before anything else, as in ``e^{a}^b!``, joining could bind it to the whole.
- An exponent that starts with ``.`` is braced: ``x^.5`` becomes ``x^{.5}``.
  MathLive reads an unbraced exponent as one character and stores ``x^{.}5``.

The joins leave text with unbalanced brackets as it is.
"""

import re
from typing import TypeGuard

from scenes.legacy_scene_utils.definitions import map_math
from scenes.legacy_scene_utils.latex_tokens import SPACE, Group, Node, fold, text
from scenes.legacy_scene_utils.symbols import too_deep

_ONE = re.compile(r"[A-Za-z0-9]")
# Not before "e+" or "e-" without digits: mathjs rejects x^.5e+x, and braces
# would make it parse.
_DECIMAL_EXPONENT = re.compile(r"(?<!\\)\^(\.\d++(?:[eE][-+]?\d++)?)(?![eE][-+])")
# After one of these, a joined exponent reads as before. Not exhaustive: before
# anything else, the exponents are kept as written.
_LOOSER_THAN_POWER = frozenset(
    {"+", "-", "*", "/", ",", "=", "<", ">", "&", "\\\\", "\\cdot", "\\times"}
)


def _braced(node: Node | None) -> TypeGuard[Group]:
    return isinstance(node, Group) and node.open == "{" and node.text.endswith("}")


def _script(nodes: list[Node], i: int, script: str) -> str | None:
    """The contents of the ``script`` at ``nodes[i]``, if a braced group or one
    letter or digit follows it, as the parser reads a script."""
    if nodes[i : i + 1] != [script] or i + 1 >= len(nodes):
        return None
    after = nodes[i + 1]
    if _braced(after):
        return after.text[1:-1]
    return after if isinstance(after, str) and _ONE.fullmatch(after) else None


def _ends_exponent(nodes: list[Node], end: int) -> bool:
    """Whether the exponent ending at ``end`` is last in its group or followed by
    one of ``_LOOSER_THAN_POWER``."""
    for i in range(end, len(nodes)):
        if SPACE.sub("", text([nodes[i]])):
            return nodes[i] in _LOOSER_THAN_POWER
    return True


def _subscripted(name: str, subscript: str) -> str:
    """``name`` with ``subscript`` nested in its last subscript, which the
    parser requires: ``a`` → ``a_{s}``, ``a_{b}`` and ``a_b`` → ``a_{b_{s}}``,
    ``a_\\theta`` → ``a_{\\theta_{s}}``. Too deep a name
    (``symbols.too_deep``) takes it after its last subscript instead."""
    if name.endswith("}") and not too_deep(name):
        start = len(name) - 1
        depth = 0
        while start >= 0:
            depth += {"}": 1, "{": -1}.get(name[start], 0)
            if depth == 0:
                break
            start -= 1
        if start > 0 and name[start - 1] == "_":
            return f"{name[:start]}{{{_subscripted(name[start + 1 : -1], subscript)}}}"
    elif last := re.search(r"_([A-Za-z0-9]|\\[A-Za-z]+)$", name):
        return f"{name[: last.start()]}_{{{last[1]}_{{{subscript}}}}}"
    return f"{name}_{{{subscript}}}"


def _join(nodes: list[Node]) -> str:
    out = list(nodes)
    for i in range(len(out) - 1, -1, -1):
        script, first = out[i], out[i + 1] if i + 1 < len(out) else None
        if script not in ("_", "^") or not _braced(first):
            continue
        # The scripts that follow the first, each nested in the one before.
        seconds = []
        j = i + 2
        while (second := _script(out, j, script)) is not None:
            seconds.append(second)
            j += 2
        if not seconds or (script == "^" and not _ends_exponent(out, j)):
            continue
        # An exponent's parts take parentheses: `(-a)^{2}` is not `-a^{2}`.
        nested = seconds[-1]
        for part in reversed([first.text[1:-1], *seconds[:-1]]):
            if script == "^":
                nested = f"\\left({part}\\right)^{{{nested}}}"
            else:
                nested = _subscripted(part, nested)
        out[i + 1 : j] = [Group("{", f"{{{nested}}}")]
    return text(out)


def rewrite(latex: str) -> str:
    latex = _DECIMAL_EXPONENT.sub(r"^{\1}", latex)
    joined = fold(latex, _join)
    return latex if joined is None else joined


def rewrite_properties(properties: dict) -> dict:
    """``properties``, a stored item's, with each math value and definition's
    left side rewritten."""
    return map_math(properties, lambda _key, latex, _params: rewrite(latex), lhs=True)
