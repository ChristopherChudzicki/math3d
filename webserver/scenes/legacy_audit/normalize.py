"""Equivalences the legacy audit accepts between an expected and an actual value.

Each one is reported under its own name, so a normalization can never hide a
difference silently: a reader sees how many comparisons needed it.
"""

import math
import re
from collections.abc import Callable, Collection, Iterable
from typing import Any

from scenes.legacy_scene_utils import (
    accented_names,
    brackets,
    constants,
    definitions,
    e_numbers,
    exponents,
    log10,
    math_grammar,
    mathjs3,
    mathquill,
    non_ascii,
    operators,
    parens,
    pdiff,
    primes,
    reserved_names,
    scripts,
    subscripts,
)

# LaTeX whitespace: "\ " (explicit space) and plain spaces. math3d-next's
# parser can treat a space as a token separator (`x y` vs `xy`), so this can
# mask a real difference; check its count in the report.
_LATEX_SPACE = re.compile(r"\\ |\s+")
_NUMBER = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"
_VECTOR = re.compile(
    rf"^\s*(?:\\left)?\[\s*({_NUMBER}(?:\s*,\s*{_NUMBER})*)\s*(?:\\right)?\]\s*$"
)
# How the translator writes a number with a large or small exponent.
_POWER = re.compile(r"(?<![\d.])(?:(\d+\.?\d*|\.\d+)\\cdot)?10\^\{(-?\d+)\}")
REL_TOL = 1e-9
ABS_TOL = 1e-9


def _latex_compact(value: str) -> str:
    return _LATEX_SPACE.sub("", value)


def _powers_as_e(value: str) -> str:
    return _POWER.sub(lambda m: f"{m[1] or 1}e{m[2]}", value)


def _as_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        try:
            return float(_powers_as_e(value.strip()))
        except ValueError:
            return None
    return None


def _as_vector(value: Any) -> list[float] | None:
    if isinstance(value, list) and all(_as_number(v) is not None for v in value):
        return [float(v) for v in value]
    if isinstance(value, str):
        match = _VECTOR.match(_powers_as_e(value))
        if match:
            return [float(v) for v in match[1].split(",")]
    return None


def _close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=REL_TOL, abs_tol=ABS_TOL)


_Rewrite = tuple[str, Callable[[str], tuple[str, list[str]]]]


def _applied(value: Any, rewrites: list[_Rewrite]) -> tuple[Any, list[str]]:
    """``value`` with ``rewrites`` applied in order, and the names of those
    that changed it."""
    if not isinstance(value, str):
        return value, []
    names = []
    for name, rewrite in rewrites:
        before = value
        value = rewrite(value)[0]
        if value != before and name not in names:
            names.append(name)
    return value, names


_ASCII: _Rewrite = ("ascii_rewrite", lambda v: (non_ascii.convert(v), []))
_MATHQUILL: _Rewrite = ("mathquill_rewrite", lambda v: (mathquill.rewrite(v), []))
_SUBSCRIPTS: _Rewrite = ("subscript_rewrite", lambda v: (subscripts.rewrite(v), []))
_SCRIPTS: _Rewrite = ("script_rewrite", lambda v: (scripts.rewrite(v), []))
# `ê` is marked before the other rewrites and decorated after them, as in the
# translator.
_MARK: _Rewrite = ("accented_name", lambda v: (accented_names.mark_text(v), []))


def _decorated(value: str) -> tuple[str, list[str]]:
    """``value`` decorated; as it is, marks and all, if it can't be, so the
    comparison fails."""
    try:
        return accented_names.decorate_text(value), []
    except accented_names.Undecorated:
        return value, []


_DECORATE: _Rewrite = ("accented_name", _decorated)
_PAREN_FENCE: _Rewrite = ("paren_fence", lambda v: (parens.fence(v), []))
# The translator's last rewrites of math text and names. The `e` number rewrite
# follows them, for math text only.
_STAR_DOT: _Rewrite = ("star_dot", lambda v: (math_grammar.dot_stars(v), []))
_SPACE_STRIP: _Rewrite = ("space_strip", lambda v: (math_grammar.strip_spaces(v), []))
_LAST: list[_Rewrite] = [_STAR_DOT, _SPACE_STRIP, _PAREN_FENCE]


def _renamed(renames: reserved_names.Renames, params: Iterable[str]) -> _Rewrite:
    """The translator's renames of reserved function names in a definition
    that takes ``params``. They come from the export, so pass 1 checks only
    that they are applied consistently; pass 2 checks which names get
    renamed, by evaluating both sides."""
    within = renames.within(params)
    return ("reserved_rename", lambda v: (reserved_names.rename(v, within), []))


_NO_RENAMES = reserved_names.Renames()


def name_rewritten(
    value: Any, renames: reserved_names.Renames = _NO_RENAMES
) -> tuple[Any, list[str]]:
    """``value`` with the rewrites the translator gives a name. ``renames``
    are the scene's renames of reserved function names."""
    if not isinstance(value, str):
        return value, []
    params = definitions.params_of(non_ascii.convert(value))
    return _applied(
        value,
        [
            _ASCII,
            _MARK,
            _MATHQUILL,
            _SUBSCRIPTS,
            _SCRIPTS,
            _DECORATE,
            _renamed(renames, params),
            *_LAST,
        ],
    )


def _constants(names: Collection[str], params: Iterable[str]) -> _Rewrite:
    """The translator's rewrite of the mathjs constants ``names`` in a
    definition that takes ``params``. Pass 1 takes ``names`` from the
    migrated scene's definitions, as the translator does; pass 2 checks the
    values."""
    active = constants.in_definition(names, params)
    return ("constant_rewrite", lambda v: (constants.rewrite(v, active), []))


def rewritten(
    value: Any,
    params: tuple[str, ...] = (),
    renames: reserved_names.Renames = _NO_RENAMES,
    rewritten_constants: Collection[str] = (),
    definition: bool = False,
) -> tuple[Any, list[str]]:
    """``value`` with the translator's rewrites applied in its order, and the
    names of those that changed it. They are the translator's own code, so
    pass 2 checks them, by evaluating both sides. ``params`` are the
    parameters of the function ``value`` is the body of; ``renames`` are the
    scene's renames of reserved function names; ``rewritten_constants`` are the
    mathjs constants the scene rewrites (``constants.rewritten_in``);
    ``definition`` says whether ``params`` are a definition's rather than an
    item function's."""
    params = tuple(accented_names.mark_text(non_ascii.convert(p)) for p in params)
    # The prime rewrite reads an item function's stored parameters, which
    # the MathQuill and subscript rewrites respell as they do the value
    # (`t_12` is stored as `t_{12}`).
    stored = tuple(_applied(p, [_MATHQUILL, _SUBSCRIPTS])[0] for p in params)
    # The translator's order: translate_legacy_scene's ASCII conversion and
    # `ê` mark, then rewrite_mathquill and its subscript rewrite,
    # rewrite_mathjs3 (with the exponent and log10 rewrites), rewrite_pdiff,
    # rewrite_operators, then translate_item's definition removal, bracket
    # fence, paren fence, script rewrite and prime rewrite, then
    # _translate_items' decorated names, renames, constants, star rewrite,
    # space strip, second paren fence and `e` numbers. The ASCII conversion and
    # decorated names here are per value, so they skip the translator's
    # scene-wide checks.
    return _applied(
        value,
        [
            _ASCII,
            _MARK,
            _MATHQUILL,
            _SUBSCRIPTS,
            ("mathjs3_rewrite", lambda v: (mathjs3.rewrite(v), [])),
            ("exponent_rewrite", lambda v: (exponents.rewrite(v), [])),
            ("log10_rewrite", lambda v: (log10.rewrite(v), [])),
            ("pdiff_rewrite", pdiff.rewrite),
            ("operator_rewrite", operators.rewrite),
            ("definition_rewrite", lambda v: definitions.rewrite(v, params)),
            ("bracket_fence", lambda v: (brackets.fence(v), [])),
            _PAREN_FENCE,
            _SCRIPTS,
            (
                "prime_rewrite",
                lambda v: (primes.rewrite(v, () if definition else stored), []),
            ),
            _DECORATE,
            _renamed(renames, params),
            _constants(rewritten_constants, params),
            *_LAST,
            ("e_number", lambda v: (e_numbers.rewrite(v), [])),
        ],
    )


def equivalence(expected: Any, actual: Any) -> str | None:
    """Return "exact", the name of the normalization that equates the two
    values, or None if they differ."""
    if expected == actual and type(expected) is type(actual):
        return "exact"
    if isinstance(expected, bool) or isinstance(actual, bool):
        return None
    if isinstance(expected, list) and isinstance(actual, list):
        if len(expected) != len(actual):
            return None
        kinds = [equivalence(e, a) for e, a in zip(expected, actual, strict=True)]
        if None in kinds:
            return None
        named = sorted({k for k in kinds if k and k != "exact"})
        return named[0] if named else "exact"
    expected_number, actual_number = _as_number(expected), _as_number(actual)
    if expected_number is not None and actual_number is not None:
        if type(expected) is not type(actual) and _close(
            expected_number, actual_number
        ):
            return "number_vs_string"
        if _close(expected_number, actual_number):
            return "numeric_tolerance"
        return None
    if isinstance(expected, str) and isinstance(actual, str):
        if _latex_compact(expected) == _latex_compact(actual):
            return "latex_whitespace"
        expected_vector, actual_vector = _as_vector(expected), _as_vector(actual)
        if (
            expected_vector is not None
            and actual_vector is not None
            and len(expected_vector) == len(actual_vector)
            and all(
                _close(e, a)
                for e, a in zip(expected_vector, actual_vector, strict=True)
            )
        ):
            return "numeric_tolerance"
    return None
