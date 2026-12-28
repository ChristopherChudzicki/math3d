import itertools
import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel

from scenes.legacy_audit import expected as table
from scenes.legacy_audit.expected import Context, Expectation, NeedsEval
from scenes.schemas import math_items as m

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "react_defaults.json").read_text()
)
DEFAULTS: dict[str, dict] = FIXTURE["defaultSettings"]
INITIAL_GRAPHICS: dict[str, dict] = FIXTURE["initialState"]["mathGraphics"]

MODELS: dict[str, type[BaseModel]] = {
    "FOLDER": m.FolderProperties,
    "VARIABLE": m.VariableProperties,
    "VARIABLE_SLIDER": m.VariableSliderProperties,
    "BOOLEAN_VARIABLE": m.BooleanVariableProperties,
    "CAMERA": m.CameraProperties,
    "AXIS": m.AxisProperties,
    "GRID": m.GridProperties,
    "POINT": m.PointProperties,
    "LINE": m.LineProperties,
    "VECTOR": m.VectorProperties,
    "PARAMETRIC_CURVE": m.ParametricCurveProperties,
    "PARAMETRIC_SURFACE": m.ParametricSurfaceProperties,
    "EXPLICIT_SURFACE": m.ExplicitSurfaceProperties,
    "EXPLICIT_SURFACE_POLAR": m.ExplicitSurfacePolarProperties,
    "IMPLICIT_SURFACE": m.ImplicitSurfaceProperties,
    "VECTOR_FIELD": m.VectorFieldProperties,
}

SLIDER_ID = "slider"


def rehydrated(item_type: str, initial_id: str | None = None) -> dict:
    """An item as math3d-react's rehydrate builds it from defaults (+ initialState)."""
    initial = INITIAL_GRAPHICS.get(initial_id, {}) if initial_id else {}
    return {"type": item_type, **DEFAULTS[item_type], **initial}


def context(
    axes: dict[str, dict] | None = None,
    slider_values: Any = None,
    item_id: str = SLIDER_ID,
) -> Context:
    default_axes = {k: rehydrated("AXIS", k) for k in ("axis-x", "axis-y", "axis-z")}
    return Context(
        item_id=item_id,
        axes=axes if axes is not None else default_axes,
        slider_values={SLIDER_ID: 0} if slider_values is None else slider_values,
    )


DEFAULT_CASES = [
    *[(t, None) for t in table.LEGACY_TYPES],
    *[(v["type"], k) for k, v in INITIAL_GRAPHICS.items()],
]


def expect(item: dict, ctx: Context | None = None) -> dict[str, Expectation]:
    exps = table.EXPECTATIONS[item["type"]](item, ctx or context())
    paths = [e.path for e in exps]
    assert len(paths) == len(set(paths)), "duplicate expectation paths"
    return {e.path: e for e in exps}


def values(item: dict, ctx: Context | None = None) -> dict[str, Any]:
    return {p: e.value for p, e in expect(item, ctx).items()}


def assemble(exps: dict[str, Expectation]) -> dict:
    root: dict = {}
    for path, exp in exps.items():
        parts = path.split(".")
        node: Any = root
        for part, nxt in itertools.pairwise(parts):
            key: Any = int(part) if isinstance(node, list) else part
            child: list | dict = [] if nxt.isdigit() else {}
            if isinstance(node, list):
                while len(node) <= key:
                    node.append(None)
                if node[key] is None:
                    node[key] = child
            else:
                node.setdefault(key, child)
            node = node[key]
        last = parts[-1]
        if isinstance(node, list):
            while len(node) <= int(last):
                node.append(None)
            node[int(last)] = exp.value
        else:
            node[last] = exp.value
    return root


def leaf_paths(obj: Any, prefix: str = "") -> set[str]:
    children: list[tuple[str, Any]]
    if isinstance(obj, dict):
        children = list(obj.items())
    elif isinstance(obj, list):
        children = [(str(i), v) for i, v in enumerate(obj)]
    else:
        return {prefix}
    paths: set[str] = set()
    for key, value in children:
        paths |= leaf_paths(value, f"{prefix}.{key}" if prefix else key)
    return paths


def test_tables_cover_all_types():
    assert set(DEFAULTS) == set(table.LEGACY_TYPES)
    assert set(table.EXPECTATIONS) == set(table.LEGACY_TYPES)
    assert set(table.COVERAGE) == set(table.LEGACY_TYPES)
    assert table.LEGACY_TYPE_TO_NEXT_TYPE.keys() == set(table.LEGACY_TYPES)


@pytest.mark.parametrize("item_type", table.LEGACY_TYPES)
def test_coverage_names_every_default_property(item_type):
    missing = set(DEFAULTS[item_type]) - {"type"} - set(table.COVERAGE[item_type])
    assert not missing


@pytest.mark.parametrize(("item_type", "initial_id"), DEFAULT_CASES)
def test_defaults_produce_valid_complete_properties(item_type, initial_id):
    exps = expect(rehydrated(item_type, initial_id))
    assert not [p for p, e in exps.items() if isinstance(e.value, NeedsEval)]
    assert all(
        e.severity in ("render", "editor", "none") and e.source for e in exps.values()
    )

    model = MODELS[item_type].model_validate(assemble(exps))

    assert set(exps) == leaf_paths(model.model_dump(mode="json"))


def test_camera_default_uses_relative_coordinates_divided_by_axis_scale():
    # axis-z has scale 1/2, so world z 0.5 is relative z 1.
    got = values(rehydrated("CAMERA", "camera"))
    assert got["position"] == "[0.5, -2, 1]"
    assert got["target"] == "[0, 0, 0]"
    assert got["useRelative"] == "true"
    assert got["updateOnDrag"] == "true"


def test_orthographic_camera_undoes_the_saved_dolly():
    camera = {
        **rehydrated("CAMERA", "camera"),
        "isOrthographic": True,
        "relativePosition": [5, -100, 50],
        "relativeLookAt": [0, 0, 0],
    }
    assert values(camera)["position"] == "[0.1, -2, 2]"


def test_computed_camera_uses_computed_expressions():
    camera = {**rehydrated("CAMERA", "camera"), "useComputed": True}
    got = values(camera)
    assert got["position"] == camera["computedPosition"]
    assert got["target"] == camera["computedLookAt"]
    assert got["useRelative"] == "false"
    assert got["updateOnDrag"] == "false"


def test_camera_needs_eval_when_axis_scale_is_not_a_plain_number():
    axes = context().axes | {
        "axis-x": {**rehydrated("AXIS", "axis-x"), "scale": "2\\pi"}
    }
    got = values(rehydrated("CAMERA", "camera"), context(axes=axes))
    assert isinstance(got["position"], NeedsEval)
    assert isinstance(got["target"], NeedsEval)


def test_zero_axis_scale_is_flat_for_the_axis_and_the_camera():
    axis_z = {**rehydrated("AXIS", "axis-z"), "scale": "0"}
    axes = context().axes | {"axis-z": axis_z}
    assert values(axis_z)["scale"] == "1/1024"
    got = values(rehydrated("CAMERA", "camera"), context(axes=axes))
    assert got["position"] == "[0.5, -2, 512]"


@pytest.mark.parametrize(
    ("manual", "slider_values", "rhs"),
    [
        ("\\pi", {SLIDER_ID: 3}, "\\pi"),
        (None, {SLIDER_ID: 0.37}, "0.37"),
        (None, {SLIDER_ID: 2.0}, "2"),
    ],
)
def test_slider_value_prefers_manual_value(manual, slider_values, rhs):
    slider = {**rehydrated("VARIABLE_SLIDER"), "value": manual}
    assert values(slider, context(slider_values=slider_values))["value.rhs"] == rhs


def test_slider_without_any_value_needs_eval():
    slider = rehydrated("VARIABLE_SLIDER")
    got = values(slider, context(slider_values={}))
    assert isinstance(got["value.rhs"], NeedsEval)


@pytest.mark.parametrize(
    ("speed", "next_speed", "duration"),
    [(0.0625, "1/16", "4"), (3, "1", "\\frac{4}{3}")],
)
def test_slider_speed_keeps_the_sweep_time(speed, next_speed, duration):
    slider = {**rehydrated("VARIABLE_SLIDER"), "speedMultiplier": speed}
    got = values(slider)
    assert (got["speedMultiplier"], got["duration"]) == (next_speed, duration)


def test_slider_speed_without_a_number_needs_eval():
    slider = {**rehydrated("VARIABLE_SLIDER"), "speedMultiplier": "s"}
    assert isinstance(values(slider)["speedMultiplier"], NeedsEval)


def test_surface_domain_is_range_u_then_range_v():
    got = values(rehydrated("PARAMETRIC_SURFACE"))
    assert got["domain.items.0.params.0"] == "v"
    assert got["domain.items.0.rhs"] == DEFAULTS["PARAMETRIC_SURFACE"]["rangeU"]
    assert got["domain.items.1.params.0"] == "u"
    assert got["domain.items.1.rhs"] == DEFAULTS["PARAMETRIC_SURFACE"]["rangeV"]
    assert (got["samples1"], got["grid1"]) == ("64", "8")


def test_surface_range_depending_on_second_parameter_swaps_sampling():
    surface = {
        **rehydrated("EXPLICIT_SURFACE_POLAR"),
        "rangeU": "_f(\\theta)=\\left[0,\\ \\theta\\right]",
        "uSamples": "10",
        "vSamples": "20",
        "gridU": "3",
        "gridV": "4",
    }
    got = values(surface)
    assert got["domain.items.0.params.0"] == "\\theta"
    assert got["domain.items.0.rhs"] == "\\left[0,\\ \\theta\\right]"
    assert got["domain.items.1.params.0"] == "r"
    assert (got["samples1"], got["samples2"], got["grid1"], got["grid2"]) == (
        "20",
        "10",
        "4",
        "3",
    )


def test_surface_color_takes_coordinates_and_rescales():
    got = values(rehydrated("PARAMETRIC_SURFACE"))
    params = [got[f"colorExpr.params.{i}"] for i in range(5)]
    assert params == ["x", "y", "z", "u", "v"]
    assert got["colorExpr.rhs"] == r"mod(\operatorname{rescale}_z\left(z\right), 1)"


def test_explicit_surface_color_keeps_a_global_z():
    surface = {
        **rehydrated("EXPLICIT_SURFACE"),
        "colorExpr": "_f(X, Y, Z, x, y)=\\arg(z(x,y))",
    }
    got = values(surface)
    params = [got[f"colorExpr.params.{i}"] for i in range(3)]
    assert params == ["x", "y", r"\$z"]
    assert "colorExpr.params.3" not in got
    assert got["colorExpr.rhs"] == "\\arg(z(x,y))"


def test_explicit_surface_color_rescales_its_own_params():
    surface = {
        **rehydrated("EXPLICIT_SURFACE"),
        "expr": "_f(s, t)=s+t",
        "colorExpr": "_f(X, Y, Z, s, t)=X+Y",
    }
    assert values(surface)["colorExpr.rhs"] == (
        r"\operatorname{rescale}_x\left(s\right)+\operatorname{rescale}_y\left(t\right)"
    )


@pytest.mark.parametrize(
    ("color", "color_expr", "rhs"),
    [
        (
            "rainbow",
            "_f(X, Y, Z, u, v)=2Z",
            r"\operatorname{mod}\left(2\operatorname{rescale}_z\left(z\right), 1\right)",
        ),
        (
            "rainbow",
            "_f(X, Y, Z, u, v)=mod(2Z, 1)",
            r"mod(2\operatorname{rescale}_z\left(z\right), 1)",
        ),
        (
            "rainbow",
            "_f(X, Y, Z, u, v)=mod(Z, 1)+1",
            r"\operatorname{mod}\left(mod(\operatorname{rescale}_z\left(z\right), 1)+1, 1\right)",
        ),
        (
            "temperature",
            "_f(X, Y, Z, u, v)=2Z",
            r"2\operatorname{rescale}_z\left(z\right)",
        ),
    ],
)
def test_rainbow_surface_color_wraps_at_one(color, color_expr, rhs):
    surface = {
        **rehydrated("PARAMETRIC_SURFACE"),
        "color": color,
        "colorExpr": color_expr,
    }
    assert values(surface)["colorExpr.rhs"] == rhs


@pytest.mark.parametrize(
    ("item_id", "item_type", "saved_visible", "shown"),
    [("p", "POINT", False, True), ("grid-yz", "GRID", True, False)],
)
def test_blank_calculated_visibility_shows_as_a_fresh_load_did(
    item_id, item_type, saved_visible, shown
):
    item = {
        **rehydrated(item_type, item_id),
        "useCalculatedVisibility": True,
        "calculatedVisibility": "\\ \\quad",
        "visible": saved_visible,
    }
    got = values(item, context(item_id=item_id))
    assert got["useCalculatedVisibility"] is False
    assert got["visible"] is shown
    assert got["calculatedVisibility"] == ""


def test_z_order_is_left_to_next_automatic_order():
    assert values(rehydrated("PARAMETRIC_SURFACE"))["zOrder"] == ""


def test_vector_field_samples_split_into_components():
    field = {**rehydrated("VECTOR_FIELD"), "samples": "\\left[n,\\ 2,\\ 5\\right]"}
    got = values(field)
    assert (got["samples1"], got["samples2"], got["samples3"]) == ("n", "2", "5")


def test_vector_field_zero_samples_become_one_over_the_first_bound():
    field = {
        **rehydrated("VECTOR_FIELD"),
        "samples": "[10, 10, 0]",
        "rangeZ": "\\left[5,\\ 1\\right]",
    }
    got = values(field)
    assert got["samples3"] == "1"
    assert got["domain.items.2.expr"] == "\\left[5,5\\right]"


HUGE = "64" + "0" * 99


@pytest.mark.parametrize(
    ("item_type", "legacy", "props"),
    [
        ("PARAMETRIC_CURVE", {"samples": "20000\\ "}, ["samples1"]),
        (
            "EXPLICIT_SURFACE",
            {"uSamples": HUGE, "vSamples": HUGE},
            ["samples1", "samples2"],
        ),
        ("IMPLICIT_SURFACE", {"samples": "300"}, ["samples"]),
        ("VECTOR_FIELD", {"samples": "[200, 2, 5]"}, ["samples1"]),
    ],
)
def test_literal_sample_count_above_the_cap_becomes_the_cap(item_type, legacy, props):
    got = values({**rehydrated(item_type), **legacy})
    for prop in props:
        assert got[prop] == str(table.MAX_SAMPLES[item_type])


@pytest.mark.parametrize(
    ("coords", "expected"),
    [
        ("[1, 2, 3, 4]", r"\left[1,2,3\right]"),
        (r"\left[a,2,3,4,.5\right]", r"\left[a,2,3\right]"),
        (r"\left[A,B,C,D\right]", r"\left[A,B,C,D\right]"),
        ("[1,2,3,4,5,6]", "[1,2,3,4,5,6]"),
        ("[1,2,3;4,5,6]", "[1,2,3;4,5,6]"),
    ],
)
def test_a_point_drops_plain_numbers_past_the_third(coords, expected):
    got = values({**rehydrated("POINT"), "coords": coords})
    assert got["coords"] == expected


@pytest.mark.parametrize(
    ("coords", "expected"),
    [
        ("[[[1,2,3],P]]", "[[1,2,3],P]"),
        ("[[1,2,3],P]", "[[1,2,3],P]"),
        ("[[a,b,c]]", "[[a,b,c]]"),
    ],
)
def test_a_line_loses_an_extra_outer_bracket(coords, expected):
    got = values({**rehydrated("LINE"), "coords": coords})
    assert got["coords"] == expected


def test_blank_z_index_becomes_zero():
    assert values({**rehydrated("GRID"), "zIndex": ""})["zIndex"] == "0"


def test_a_function_body_carries_its_params_for_the_definition_rewrite():
    curve = {**rehydrated("PARAMETRIC_CURVE"), "expr": "_f(t)=e(t=0)+t"}
    variable = {**rehydrated("VARIABLE"), "name": "g(s, t)", "value": "e(t=0)+t"}
    assert expect(curve)["expr.rhs"].params == ("t",)
    assert expect(variable)["value.rhs"].params == ("s", " t")
