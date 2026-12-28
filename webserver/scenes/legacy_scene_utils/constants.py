"""A legacy scene's ``PI`` and ``E``, written ``\\pi`` and ``e``.

math3d-react's scope had every mathjs constant, so ``PI`` was π and ``E`` was
e. Of mathjs's constants, math3d-next keeps only ``pi``, ``e``, ``tau``, ``i``
and ``Infinity``, so both are undefined. A constant stays as written where
the scene defines it or the name it becomes (``pi``, ``e``), and in a
definition that takes either as a parameter. A scene that reads ``phi``
undefined gets a variable for it instead (``golden_ratio.py``).

Only the whole name is rewritten: not ``PIx``, ``E_1``, ``\\Epsilon``, a
subscript's letter (``x_E``, ``x_{E}``), ``\\operatorname{E}`` or ``\\text{…}``,
nor an ``E`` between a number and a sign, ``1.5E-3``, which mathjs read as
scientific notation. Inside an accent it is rewritten (``\\vec{E}`` becomes
``\\vec{e}``); no legacy field has one.
"""

import re
from collections.abc import Collection, Iterable
from collections.abc import Set as AbstractSet

from scenes.legacy_scene_utils.definitions import map_math
from scenes.legacy_scene_utils.reserved_names import (
    defined_names,
    name_of,
    name_tokens,
    names_in,
)

CONSTANTS = {"PI": "\\pi", "E": "e"}
# The names that keep each constant as written, where defined: its own, and
# that of what it is rewritten to.
_KEPT_BY = {name: {name} | names_in(latex) for name, latex in CONSTANTS.items()}

_DIGIT = re.compile(r"\d")


def rewrite(latex: str, names: Collection[str]) -> str:
    """``latex`` with each of ``names``, keys of ``CONSTANTS``, rewritten."""
    if not any(name in latex for name in names):
        return latex
    tokens = [match[0] for match, _ in name_tokens(latex)]
    out: list[str] = []
    for i, token in enumerate(tokens):
        # The neighbouring tokens' text.
        before = tokens[i - 1] if i > 0 else ""
        after = tokens[i + 1] if i + 1 < len(tokens) else ""
        rewritable = (
            token in names
            # A subscript name_tokens doesn't take whole: `E_{P_{x}}`.
            and not after.startswith("_")
            and not (token == "E" and _DIGIT.match(before) and after in ("+", "-"))
        )
        out.append(CONSTANTS[token] if rewritable else token)
    return "".join(out)


def _rewritable(
    names: Collection[str], taken: AbstractSet[str | None]
) -> frozenset[str]:
    """``names`` less those that the names ``taken`` keep as written."""
    return frozenset(n for n in names if not _KEPT_BY[n] & taken)


def rewritten_in(items: list[dict]) -> frozenset[str]:
    """The constants rewritten in ``items``, a translated scene's: those it
    defines neither as written nor as what they're rewritten to."""
    return _rewritable(CONSTANTS, defined_names(items))


def in_definition(names: Collection[str], params: Iterable[str]) -> frozenset[str]:
    """Of the scene's ``names`` (``rewritten_in``), those rewritten in a
    definition that takes ``params``."""
    return _rewritable(names, {name_of(p) for p in params})


def rewrite_scene(items: list[dict]) -> list[dict]:
    """``items``, a translated scene's, with its constants rewritten."""
    names = rewritten_in(items)

    def apply(_key: str, latex: str, params: Collection[str]) -> str:
        return rewrite(latex, in_definition(names, params))

    return [
        {**item, "properties": map_math(item["properties"], apply)} for item in items
    ]
