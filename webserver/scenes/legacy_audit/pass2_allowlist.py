"""Accepted pass-2 differences.

Each entry matches root `differ` or `regression` pairs and cites the app code
or owner decision that makes the difference acceptable. Matching pairs are
reported apart and don't make a scene unclean; their dependents inherit the
entry by not being roots.

`REPLAYS` accepts a root `differ` pair when math3d-next, re-evaluated with one
math3d-react convention swapped in (packages/legacy-audit `CONVENTIONS`),
gives math3d-react's value, or a `differ` pair an entry here accepts: that
convention is the whole unaccepted difference.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from scenes.legacy_audit.evaluation import (
    SURFACE_DOMAIN_TYPES,
    _is_complex,
    _is_number,
)
from scenes.legacy_audit.expected import MAX_SAMPLES

if TYPE_CHECKING:
    from scenes.legacy_audit.evaluation import Pair


@dataclass(frozen=True)
class Entry:
    outcome: str
    # A prefix of the pair's detail: its differ signature, or its error
    # template ("eval: Undefined function X").
    detail: str
    reason: str
    item_type: str | None = None
    next_field: str | None = None
    legacy_value: Callable[[Any], bool] | None = None
    # Sees both values: (legacy, next).
    values: Callable[[Any, Any], bool] | None = None

    def matches(self, pair: Pair) -> bool:
        return (
            pair.outcome == self.outcome
            and (pair.detail or "").startswith(self.detail)
            and self.item_type in (None, pair.spec.item_type)
            and self.next_field in (None, pair.spec.next_field)
            and (self.legacy_value is None or self.legacy_value(pair.legacy.value))
            and (self.values is None or self.values(pair.legacy.value, pair.next.value))
        )


def _one_nonreal_vector(value: Any) -> bool:
    """One 3-vector with a NaN or non-real complex component."""
    return (
        isinstance(value, list)
        and len(value) == 3
        and not any(isinstance(x, list) for x in value)
        and any(
            x == {"nonfinite": "NaN"} or (_is_complex(x) and x["im"] != 0)
            for x in value
        )
    )


def _flattened(legacy: Any, nxt: Any) -> bool:
    """`nxt` is the range `legacy` collapsed to `[a, a]`, `a` its first bound."""
    return isinstance(legacy, list) and len(legacy) == 2 and nxt == [legacy[0]] * 2


def _ranges_flattened(legacy: Any, nxt: Any) -> bool:
    """Each next range is the legacy one or `[a, a]`, `a` its first bound. A
    pair for one direction compares that direction's range alone."""
    if _flattened(legacy, nxt) and not isinstance(legacy[0], list):
        return True
    return (
        isinstance(legacy, list)
        and isinstance(nxt, list)
        and len(legacy) == len(nxt)
        and all(n == r or _flattened(r, n) for r, n in zip(legacy, nxt, strict=True))
    )


def _capped_samples(cap: int) -> Callable[[Any, Any], bool]:
    """math3d-react's count is above `cap` and math3d-next's is `cap`."""
    return lambda legacy, nxt: _is_number(legacy) and legacy > cap and nxt == cap


_SAMPLE_FIELDS = [
    ("PARAMETRIC_CURVE", "samples1"),
    *(
        (item_type, next_field)
        for item_type in SURFACE_DOMAIN_TYPES
        for next_field in ("samples1", "samples2")
    ),
    ("IMPLICIT_SURFACE", "samples"),
    *(("VECTOR_FIELD", f"samples{i}") for i in (1, 2, 3)),
]

ZERO_SAMPLES_DECISION = (
    "owner decision 2026-11-04 "
    "(tk-legacy-vector-fields-with-0-samples-in-a-directi-f57cfc)"
)

# Fields math3d-next validates with realFunc (next:validators/src/validators.ts),
# from next:mathitem-configs/src/items.
_REAL_FUNC_FIELDS = [
    ("PARAMETRIC_CURVE", "expr"),
    ("PARAMETRIC_SURFACE", "expr"),
    ("PARAMETRIC_SURFACE", "colorExpr"),
    ("EXPLICIT_SURFACE", "expr"),
    ("EXPLICIT_SURFACE", "colorExpr"),
    ("EXPLICIT_SURFACE_POLAR", "expr"),
    ("EXPLICIT_SURFACE_POLAR", "colorExpr"),
    ("IMPLICIT_SURFACE", "lhs"),
    ("IMPLICIT_SURFACE", "rhs"),
    ("VECTOR_FIELD", "expr"),
]

ALLOWLIST: list[Entry] = (
    [
        Entry(
            "differ",
            "complex_vs_nan",
            "`realFunc`'s `Number(...)` makes a complex output `NaN`, which isn't "
            "drawn; "
            "owner decision 2026-11-01 (tk-math3d-next-realfunc-turns-a-complex-output-into-0f7f11)",
            item_type,
            next_field,
        )
        for item_type, next_field in _REAL_FUNC_FIELDS
    ]
    + [
        Entry(
            "differ",
            "complex_vs_nan",
            "Most differing samples fall outside the drawn range. Within it, "
            "math3d-next skips rows where a bound is complex; math3d-react does the "
            "same with one complex bound, and with two throws every frame and never "
            "loads the scene; owner "
            "decision 2026-11-03 (tk-legacy-complex-surface-domains-complex-in-react--ce1718)",
            item_type,
            "domain",
        )
        for item_type in SURFACE_DOMAIN_TYPES
    ]
    + [
        Entry(
            "regression",
            "validate: this must be a positive number",
            "A 0 count the translator keeps (its range isn't a literal [a, b], or "
            "it is computed): MathBox's volume rejects it, leaving it unset, and "
            "its voxel allocates `dims.width || 1` etc., so math3d-react and "
            "math3d-next's MathBox renderer both draw one layer; "
            + ZERO_SAMPLES_DECISION,
            "VECTOR_FIELD",
            next_field,
        )
        for next_field in ("samples1", "samples2", "samples3")
    ]
    + [
        Entry(
            "differ",
            "zero_vs_value",
            "The translator writes a literal 0 count as 1 over a flat range "
            "(scenes/legacy_scene_utils/translate.py `flatten_zero_samples`), "
            "which draws the same layer; " + ZERO_SAMPLES_DECISION,
            "VECTOR_FIELD",
            next_field,
            legacy_value=lambda v: v == 0,
        )
        for next_field in ("samples1", "samples2", "samples3")
    ]
    + [
        Entry(
            "differ",
            "",
            "A direction with a literal 0 count is flattened to [a, a], a its first "
            "bound, where math3d-react draws its one layer; " + ZERO_SAMPLES_DECISION,
            "VECTOR_FIELD",
            "domain",
            values=_ranges_flattened,
        )
    ]
    + [
        Entry(
            "differ",
            "zero_vs_value",
            "math3d-next rejects a 0 axis scale, since it divides camera coordinates "
            "by it (next:app/src/features/viewport/shared/coordinates.ts), so the "
            "translator makes it "
            "1/1024: flat to the eye; owner decision 2026-11-03 "
            "(tk-legacy-scenes-with-an-axis-scale-of-0-show-the-p-7fea41)",
            "AXIS",
            "scale",
        )
    ]
    + [
        Entry(
            "regression",
            "validate: this tuple value has too ",
            "math3d-react passes any length to a 3-channel MathBox array, which reads "
            "the list in threes; math3d-next's error for coords that aren't 3 numbers "
            "is the more accurate behaviour, except that the translator keeps the "
            "first 3 of 4 or 5; owner decisions 2026-11-05 and 2026-12-28 "
            "(tk-legacy-points-whose-coords-aren-t-3-numbers-acce-53723e)",
            "POINT",
            "coords",
        )
    ]
    + [
        Entry(
            "regression",
            "validate: ",
            "Neither app draws it: math3d-react draws nothing at a NaN position, and "
            "a complex entry becomes NaN in a point's MathBox array or fails a "
            "vector's `validateVector`; "
            "math3d-next rejects it and draws nothing "
            "(next:app/src/features/viewport/mathbox/graphics); owner decision "
            "2026-11-07 (tk-legacy-points-vectors-with-nan-or-complex-coordi-343596)",
            item_type,
            next_field,
            _one_nonreal_vector,
        )
        for item_type, next_field in (
            ("POINT", "coords"),
            ("VECTOR", "components"),
            ("VECTOR", "tail"),
        )
    ]
    + [
        Entry(
            "differ",
            "",
            "math3d-next draws a count above its cap at the cap, with an error on "
            "the field (next:mathitem-configs/src/shared.ts); the translator clamps "
            "a literal count, which leaves no error (scenes/legacy_scene_utils/"
            "translate.py `capped_samples`); owner decisions 2026-11-21 "
            "(tk-a-sample-count-of-infinity-for-example-1-0-throw-99ff1b) and "
            "2026-12-06 (PR 1622)",
            item_type,
            next_field,
            values=_capped_samples(MAX_SAMPLES[item_type]),
        )
        for item_type, next_field in _SAMPLE_FIELDS
    ]
    + [
        Entry(
            "differ",
            "react_error_only",
            "math3d-next has a value or NaN at each point where math3d-react threw, "
            "as `next_only_ok` accepts for a whole field; owner decision 2026-12-08, "
            "following the decisions of 2026-12-06 that a bad sample is not an error "
            "(PR 1627) and that a real-only function of a complex number is NaN "
            "(PR 1631)",
        ),
        Entry(
            "differ",
            "next_error_in_vector_retry",
            "Only the audit's vector retries differ, which pass a vector to every "
            "argument: mathjs 11.0.0 stopped applying trigonometric functions, "
            "`exp`, `log`, `sqrt` and `cbrt` to a vector element by element "
            "(mathjs HISTORY.md), and a function the app calls with numbers is "
            "unaffected; owner decision 2026-12-08",
            "VARIABLE",
        ),
    ]
)

REPLAYS: dict[str, str] = {
    "round": "math3d-react's mathjs 3 rounds .5 toward +∞ (`Math.round`); mathjs 15 "
    "rounds it away from zero; owner decision 2026-11-02 "
    "(tk-pass-2-replay-known-library-convention-changes-s-6acbab)",
    "complex_add": "math3d-react's complex.js 2.0.4 adds infinities component-wise, "
    "so `arg(log 0)` is π; 2.4.3 makes the sum (∞, ∞), whose `arg` is π/4; owner "
    "decision 2026-11-02 (tk-complex-js-arg-of-the-point-at-infinity-is-4-it--61b5fe)",
    "principal_pow": "math3d-react's `^` takes the principal root, so `(-8)^(1/3)` is "
    "complex and isn't drawn; math3d-next takes the real root, -2, when the exponent's "
    "value is p/q with q odd and below 100, so a graph such as `x^(1/3)` gains the "
    "part where the base is negative; owner decision 2026-11-13 "
    "(tk-decision-needed-what-a-negative-base-to-a-fracti-368eb1)",
}
