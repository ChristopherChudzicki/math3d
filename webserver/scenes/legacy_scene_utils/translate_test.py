from typing import Any

import pytest

from scenes.legacy_scene_utils.issue_log import Severity
from scenes.legacy_scene_utils.symbols import depends_on, symbol_text
from scenes.legacy_scene_utils.translate import (
    MAX_SAMPLES,
    ItemMigrator,
    capped_samples,
    wrapped_at_one,
)
from scenes.schemas.math_items import ExplicitSurfaceItem, VariableItem


def test_axis():
    migrator = ItemMigrator()
    data_in = {"type": "AXIS", "description": "test axis"}
    expected_out: dict[str, Any] = {
        "id": "some-id",
        "type": "AXIS",
        "properties": {
            "axis": "x",
            "label": "",
            "color": "#808080",
            "description": "test axis",
            "divisions": "10",
            "end": "true",
            "labelVisible": "true",
            "max": "+5",
            "min": "-5",
            "opacity": "1",
            "scale": "1",
            "size": "2",
            "start": "false",
            "ticksVisible": "true",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "1",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert actual_out == expected_out


def test_boolean_variable():
    migrator = ItemMigrator()
    data_in = {
        "type": "BOOLEAN_VARIABLE",
        "description": "test boolean variable",
    }
    expected_out = {
        "id": "some-id",
        "type": "BOOLEAN_VARIABLE",
        "properties": {
            "description": "test boolean variable",
            "value": {"lhs": "switch", "rhs": "true", "type": "assignment"},
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        (
            {
                "relativePosition": [0.1, 0.2, 0.3],
                "computedPosition": "[1+1, 2, 3]",
                "relativeLookAt": [0, 0, -0.1],
                "computedLookAt": "[0, 0, -1]",
                "useComputed": False,
            },
            {
                "useRelative": "true",
                "position": "\\left[0.1, 0.2, 0.6\\right]",
                "target": "\\left[0.0, 0.0, -0.2\\right]",
            },
        ),
        (
            {
                "relativePosition": [0.1, 0.2, 0.3],
                "computedPosition": "[1+1, 2, 3]",
                "relativeLookAt": [0, 0, -0.1],
                "computedLookAt": "[0, 0, -1]",
                "useComputed": True,
            },
            {
                "useRelative": "false",
                "position": "\\left[1+1, 2, 3\\right]",
                "target": "\\left[0, 0, -1\\right]",
                "updateOnDrag": "false",
            },
        ),
        (
            {"relativePosition": [0, -2, 0], "relativeLookAt": [0, 0, 0]},
            {
                "position": "\\left[0.0, -2.0, 0.0\\right]",
                "target": "\\left[0.0, 0.0, 0.0\\right]",
            },
        ),
        (
            # math3d-react saves an orthographic camera dollied 50x away from
            # its target; math3d-next stores the un-dollied position.
            {
                "isOrthographic": True,
                "relativePosition": [0, 0, 50],
                "relativeLookAt": [0, 0, 0],
            },
            {
                "isOrthographic": "true",
                "position": "\\left[0.0, 0.0, 2.0\\right]",
                "target": "\\left[0.0, 0.0, 0.0\\right]",
            },
        ),
    ],
)
def test_camera(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {
        "type": "CAMERA",
        "description": "test camera",
        **in_patch,
    }
    expected_out = {
        "id": "some-id",
        "type": "CAMERA",
        "properties": {
            "description": "test camera",
            "isOrthographic": "false",
            "isPanEnabled": "false",
            "isRotateEnabled": "true",
            "isZoomEnabled": "true",
            "position": "\\left[0.5, -2, 0.5\\right]",
            "target": "\\left[0, 0, 0\\right]",
            "updateOnDrag": "true",
            "useRelative": "true",
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        (
            {
                "visible": False,
                "useCalculatedVisibility": True,
                "calculatedVisibility": "!false",
            },
            {
                "visible": False,
                "useCalculatedVisibility": True,
                "calculatedVisibility": "!false",
            },
        ),
        (
            {
                "visible": False,
                "useCalculatedVisibility": False,
                "calculatedVisibility": "!true",
            },
            {
                "visible": False,
                "useCalculatedVisibility": False,
                "calculatedVisibility": "!true",
            },
        ),
        (
            {
                "visible": False,
                "useCalculatedVisibility": False,
                "calculatedVisibility": "\\ ",
            },
            {
                "visible": False,
                "useCalculatedVisibility": False,
                "calculatedVisibility": "",
            },
        ),
        (
            {
                "useCalculatedVisibility": True,
                "calculatedVisibility": "\\ \\,",
                "visible": False,
            },
            {
                "visible": True,
                "useCalculatedVisibility": False,
                "calculatedVisibility": "",
            },
        ),
        (
            {"color": "rainbow", "colorExpr": "_f(X, Y, Z, x, y)=x+y"},
            {
                "color": "rainbow",
                "colorExpr": {
                    "params": ["x", "y", "z"],
                    "rhs": "\\operatorname{mod}\\left(x+y, 1\\right)",
                    "type": "function",
                },
            },
        ),
        (
            {"color": "temperature", "colorExpr": "_f(X, Y, Z, x, y)=x+y"},
            {
                "color": "temperature",
                "colorExpr": {
                    "params": ["x", "y", "z"],
                    "rhs": "x+y",
                    "type": "function",
                },
            },
        ),
        (
            # math3d-next samples y first when x's range depends on it.
            {"rangeU": "_f(y)=[0, y]", "uSamples": "10", "gridV": "3"},
            {
                "domain": {
                    "items": [
                        {
                            "params": ["y"],
                            "rhs": "\\left[0, y\\right]",
                            "type": "function",
                        },
                        {
                            "params": ["x"],
                            "rhs": "\\left[-2,\\ 2\\right]",
                            "type": "function",
                        },
                    ],
                    "type": "array",
                },
                "samples1": "64",
                "samples2": "10",
                "grid1": "3",
                "grid2": "8",
            },
        ),
    ],
)
def test_explicit_surface(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {"type": "EXPLICIT_SURFACE", **in_patch}
    expected_out = {
        "id": "some-id",
        "type": "EXPLICIT_SURFACE",
        "properties": {
            "color": "#3090FF",
            "colorExpr": {
                "params": ["x", "y", "z"],
                "rhs": "mod\\left(\\operatorname{rescale}_z\\left(z\\right), 1\\right)",
                "type": "function",
            },
            "description": "Explicit Surface",
            "domain": {
                "items": [
                    {
                        "params": ["y"],
                        "rhs": "\\left[-2,\\ 2\\right]",
                        "type": "function",
                    },
                    {
                        "params": ["x"],
                        "rhs": "\\left[-2,\\ 2\\right]",
                        "type": "function",
                    },
                ],
                "type": "array",
            },
            "expr": {
                "params": ["x", "y"],
                "rhs": "x^2-y^2",
                "type": "function",
            },
            "grid1": "8",
            "grid2": "8",
            "gridOpacity": "0.5",
            "gridWidth": "2",
            "opacity": "0.75",
            "samples1": "64",
            "samples2": "64",
            "shaded": "true",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        (
            {
                "useCalculatedVisibility": False,
                "calculatedVisibility": "!false",
                "visible": False,
            },
            {
                "useCalculatedVisibility": False,
                "calculatedVisibility": "!false",
                "visible": False,
            },
        ),
    ],
)
def test_explicit_surface_polar(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {"type": "EXPLICIT_SURFACE_POLAR", **in_patch}
    expected_out = {
        "id": "some-id",
        "type": "EXPLICIT_SURFACE_POLAR",
        "properties": {
            "color": "#3090FF",
            "colorExpr": {
                "params": ["x", "y", "z", "r", "\\theta"],
                "rhs": "mod\\left(\\operatorname{rescale}_z\\left(z\\right), 1\\right)",
                "type": "function",
            },
            "description": "Explicit Surface (Polar)",
            "domain": {
                "items": [
                    {
                        "params": ["\\theta"],
                        "rhs": "\\left[0,\\ 3\\right]",
                        "type": "function",
                    },
                    {
                        "params": ["r"],
                        "rhs": "\\left[-\\pi,\\ \\pi\\right]",
                        "type": "function",
                    },
                ],
                "type": "array",
            },
            "expr": {
                "params": ["r", "\\theta"],
                "rhs": "\\frac{1}{4}r^2\\cdot\\cos\\left(3\\theta\\right)",
                "type": "function",
            },
            "grid1": "8",
            "grid2": "8",
            "gridOpacity": "0.5",
            "gridWidth": "2",
            "opacity": "0.75",
            "samples1": "64",
            "samples2": "64",
            "shaded": "true",
            "visible": "false",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_folder():
    migrator = ItemMigrator()
    data_in = {
        "type": "FOLDER",
        "isCollapsed": True,
        "description": "test folder",
    }
    expected_out = {
        "id": "some-id",
        "type": "FOLDER",
        "properties": {"description": "test folder", "isCollapsed": "true"},
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        ({}, {}),
        ({"width": "2", "snap": True}, {"width": "2", "snap": "true"}),
        ({"zIndex": ""}, {"zIndex": "0"}),
        ({"zIndex": "2"}, {"zIndex": "2"}),
    ],
)
def test_grid(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {"type": "GRID", "color": "red", **in_patch}
    expected_out = {
        "id": "some-id",
        "type": "GRID",
        "properties": {
            "axes": "xy",
            "color": "red",
            "description": "Grid",
            "divisions": "\\left[10,\\ 10\\right]",
            "opacity": "1",
            "snap": "false",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "1/2",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_implicit_surface():
    migrator = ItemMigrator()
    data_in = {
        "type": "IMPLICIT_SURFACE",
    }
    expected_out = {
        "id": "some-id",
        "type": "IMPLICIT_SURFACE",
        "properties": {
            "color": "#3090FF",
            "description": "Implicit Surface",
            "domain": {
                "items": [
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                ],
                "type": "array",
            },
            "lhs": {
                "params": ["x", "y", "z"],
                "rhs": "x^2+y^2",
                "type": "function",
            },
            "opacity": "1",
            "rhs": {
                "params": ["x", "y", "z"],
                "rhs": "z^2+1",
                "type": "function",
            },
            "samples": "20",
            "shaded": "true",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_line():
    migrator = ItemMigrator()
    data_in = {
        "type": "LINE",
    }
    expected_out = {
        "id": "some-id",
        "type": "LINE",
        "properties": {
            "color": "#3090FF",
            "coords": "\\left[\\left[1,1,1\\right], \\left[-1,1,-1\\right]\\right]",
            "description": "Line",
            "end": "false",
            "label": "",
            "labelVisible": "false",
            "opacity": "1",
            "size": "6",
            "start": "false",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "4",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_parametric_curve():
    migrator = ItemMigrator()
    data_in = {
        "type": "PARAMETRIC_CURVE",
    }
    expected_out = {
        "id": "some-id",
        "type": "PARAMETRIC_CURVE",
        "properties": {
            "color": "#3090FF",
            "description": "Parametric Curve",
            "domain": {
                "items": [{"expr": "\\left[-2\\pi,\\ 2\\pi\\right]", "type": "expr"}],
                "type": "array",
            },
            "end": "false",
            "expr": {
                "params": ["t"],
                "rhs": "\\left[\\cos\\left(t\\right),\\ \\sin\\left(t\\right),\\ t\\right]",
                "type": "function",
            },
            "opacity": "1",
            "samples1": "128",
            "size": "6",
            "start": "false",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "4",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_parametric_surface():
    migrator = ItemMigrator()
    data_in = {
        "type": "PARAMETRIC_SURFACE",
    }
    expected_out = {
        "id": "some-id",
        "type": "PARAMETRIC_SURFACE",
        "properties": {
            "color": "#3090FF",
            "colorExpr": {
                "params": ["x", "y", "z", "u", "v"],
                "rhs": "mod\\left(\\operatorname{rescale}_z\\left(z\\right), 1\\right)",
                "type": "function",
            },
            "description": "Parametric Surface",
            "domain": {
                "items": [
                    {
                        "params": ["v"],
                        "rhs": "\\left[-\\pi,\\ \\pi\\right]",
                        "type": "function",
                    },
                    {
                        "params": ["u"],
                        "rhs": "\\left[-3, 3\\right]",
                        "type": "function",
                    },
                ],
                "type": "array",
            },
            "expr": {
                "params": ["u", "v"],
                "rhs": "\\left[v\\cdot\\cos\\left(u\\right),v\\cdot\\sin\\left(u\\right),v\\right]",
                "type": "function",
            },
            "grid1": "8",
            "grid2": "8",
            "gridOpacity": "0.5",
            "gridWidth": "2",
            "opacity": "0.75",
            "samples1": "64",
            "samples2": "64",
            "shaded": "true",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_point():
    migrator = ItemMigrator()
    data_in = {
        "type": "POINT",
    }
    expected_out = {
        "id": "some-id",
        "type": "POINT",
        "properties": {
            "color": "#3090FF",
            "coords": "\\left[0,0,0\\right]",
            "description": "Point",
            "label": "",
            "labelVisible": "false",
            "opacity": "1",
            "size": "16",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("coords", "expected"),
    [
        (r"\left[1,2,-3,\ 4.5\right]", r"\left[1,2,-3\right]"),
        # A plain `[…]`, and coordinates that aren't numbers.
        ("[a+1,f(1,2),3,0,0]", r"\left[a+1,f\left(1,2\right),3\right]"),
    ],
)
def test_a_point_of_4_or_5_coordinates_keeps_its_first_3(coords, expected):
    migrator = ItemMigrator()
    item = migrator.translate_item({"type": "POINT", "coords": coords}, "some-id")
    assert item.model_dump()["properties"]["coords"] == expected
    assert "Removed coordinates past the third" in migrator.log.issues()[0].message


@pytest.mark.parametrize(
    "coords",
    [
        r"\left[A,B,C,D\right]",  # may be a list of points
        r"\left[1,2,3;4,5,6\right]",  # two points
        r"\left[1,2,3,4,5,6\right]",  # two points in math3d-react
    ],
)
def test_point_coordinates_that_may_be_several_points_are_kept(coords):
    migrator = ItemMigrator()
    item = migrator.translate_item({"type": "POINT", "coords": coords}, "some-id")
    assert item.model_dump()["properties"]["coords"] == coords
    assert migrator.log.issues() == []


@pytest.mark.parametrize(
    ("coords", "expected"),
    [
        (
            r"\left[\left[\left[a,0,0\right],P\right]\right]",
            r"\left[\left[a,0,0\right],P\right]",
        ),
        ("[[P,Q,R,S]]", r"\left[P,Q,R,S\right]"),
        # Already a line, or possibly one point.
        (
            r"\left[\left[1,2,3\right],P\right]",
            r"\left[\left[1,2,3\right],P\right]",
        ),
        (r"\left[\left[a,b,c\right]\right]", r"\left[\left[a,b,c\right]\right]"),
    ],
)
def test_an_extra_outer_bracket_around_a_line_is_removed(coords, expected):
    item = ItemMigrator().translate_item({"type": "LINE", "coords": coords}, "some-id")
    assert item.model_dump()["properties"]["coords"] == expected


def test_variable():
    migrator = ItemMigrator()
    data_in = {
        "type": "VARIABLE",
    }
    expected_out = {
        "id": "some-id",
        "type": "VARIABLE",
        "properties": {
            "description": "Variable or Function",
            "value": {"lhs": "f(x)", "rhs": "e^x", "type": "assignment"},
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        ({}, {}),
        ({"speedMultiplier": 0.0625}, {"speedMultiplier": "1/16"}),
        # math3d-next has no 1.5x; 1x over 4/1.5 s keeps the sweep time.
        (
            {"speedMultiplier": 1.5},
            {"speedMultiplier": "1", "duration": "\\frac{8}{3}"},
        ),
        ({"speedMultiplier": "fast"}, {"speedMultiplier": "1"}),
        # A name is math: MathQuill's subscript run is braced, as in its uses.
        (
            {"name": "g_xslider"},
            {"value": {"lhs": "g_{xslider}", "rhs": "None", "type": "assignment"}},
        ),
    ],
)
def test_variable_slider(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {"type": "VARIABLE_SLIDER", **in_patch}
    expected_out = {
        "id": "some-id",
        "type": "VARIABLE_SLIDER",
        "properties": {
            "description": "Variable Slider",
            "duration": "4",
            "fps": "60",
            "isAnimating": "false",
            "range": {"items": ["-5", "5"], "type": "array"},
            "speedMultiplier": "1",
            "value": {"lhs": "T", "rhs": "None", "type": "assignment"},
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_vector():
    migrator = ItemMigrator()
    data_in = {
        "type": "VECTOR",
    }
    expected_out = {
        "id": "some-id",
        "type": "VECTOR",
        "properties": {
            "color": "#3090FF",
            "components": "\\left[3,2,1\\right]",
            "description": "Vector",
            "end": "true",
            "label": "",
            "labelVisible": "false",
            "opacity": "1",
            "size": "6",
            "start": "false",
            "tail": "\\left[0,0,0\\right]",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "4",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def vector_field_domain(z: str) -> dict:
    default = {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"}
    return {"items": [default, default, {"expr": z, "type": "expr"}], "type": "array"}


@pytest.mark.parametrize(
    ("in_patch", "out_patch"),
    [
        (
            {},
            {},
        ),
        (
            {"samples": "[10, 20, 30]"},
            {
                "samples1": "10",
                "samples2": "20",
                "samples3": "30",
            },
        ),
        (
            {"samples": "\\left[4,\\ 6,\\ 8\\right]"},
            {
                "samples1": "4",
                "samples2": "6",
                "samples3": "8",
            },
        ),
        (
            {"samples": "\\left[\\min\\left(a,b\\right),2,3\\right]"},
            {
                "samples1": "\\min\\left(a,b\\right)",
                "samples2": "2",
                "samples3": "3",
            },
        ),
        (
            {"samples": "S_{1}"},
            {
                "samples1": "S_{1}\\left[1\\right]",
                "samples2": "S_{1}\\left[2\\right]",
                "samples3": "S_{1}\\left[3\\right]",
            },
        ),
        (
            {"samples": "n\\cdot\\left[1,1,1\\right]"},
            {
                "samples1": "\\left(n\\cdot\\left[1,1,1\\right]\\right)\\left[1\\right]",
                "samples2": "\\left(n\\cdot\\left[1,1,1\\right]\\right)\\left[2\\right]",
                "samples3": "\\left(n\\cdot\\left[1,1,1\\right]\\right)\\left[3\\right]",
            },
        ),
        # math3d-react draws a 0 count as one layer at the range's first bound.
        (
            {"samples": "[10, 10, 0]", "rangeZ": "\\left[5,\\ 1\\right]"},
            {
                "samples3": "1",
                "domain": vector_field_domain(z="\\left[5,5\\right]"),
            },
        ),
        (
            {"samples": "[10, 10, 0]", "rangeZ": "R"},
            {
                "samples3": "0",
                "domain": vector_field_domain(z="R"),
            },
        ),
    ],
)
def test_vector_field(in_patch, out_patch):
    migrator = ItemMigrator()
    data_in = {"type": "VECTOR_FIELD", **in_patch}
    expected_out = {
        "type": "VECTOR_FIELD",
        "id": "some-id",
        "properties": {
            "color": "#3090FF",
            "description": "Vector Field",
            "domain": {
                "items": [
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                    {"expr": "\\left[-5,\\ 5\\right]", "type": "expr"},
                ],
                "type": "array",
            },
            "end": "true",
            "expr": {
                "params": ["x", "y", "z"],
                "rhs": "\\frac{\\left[y,\\ -x,\\ 0\\right]}{\\sqrt{x^2+y^2}}",
                "type": "function",
            },
            "opacity": "1",
            "samples1": "10",
            "samples2": "10",
            "samples3": "5",
            "scale": "1",
            "size": "6",
            "start": "false",
            "visible": True,
            "calculatedVisibility": "",
            "useCalculatedVisibility": False,
            "width": "2",
            "zBias": "0",
            "zIndex": "0",
            "zOrder": "",
            **out_patch,
        },
    }
    actual_out = migrator.translate_item(data_in, "some-id").model_dump(mode="json")
    assert expected_out == actual_out


def test_unknown_legacy_property_is_ignored_and_logged():
    migrator = ItemMigrator()
    item = migrator.translate_item(
        {"type": "EXPLICIT_SURFACE", "samples": "5"}, "some-id"
    )
    assert item.type == "EXPLICIT_SURFACE"
    assert [i.message for i in migrator.log.issues()] == [
        "some-id: Ignored unknown EXPLICIT_SURFACE properties: samples"
    ]


def test_a_definition_in_a_value_is_removed_with_a_warning():
    migrator = ItemMigrator()
    item = migrator.translate_item(
        {"type": "EXPLICIT_SURFACE", "expr": "_f(x,y)=z=3-x"}, "some-id"
    )
    assert isinstance(item, ExplicitSurfaceItem)
    assert item.properties.expr.rhs == "3-x"
    assert [i.message for i in migrator.log.issues()] == [
        "some-id: Removed a definition in expr, kept its value: z="
    ]


@pytest.mark.parametrize(
    ("rhs", "param", "expected"),
    [
        ("\\left[0,y_{1}\\right]", "y_{1}", True),
        ("\\theta+1", "\\theta", True),
        ("x_1", "x", False),
        # A subscript is one letter or digit or one braced group.
        ("x_1y", "x_1", True),
        ("x_{12}y", "x_{12}", True),
        # A Greek letter or a lone sign in a subscript joins the name.
        ("v_{\\theta}+1", "v_\\theta", True),
        ("v_{+}+1", "v_{+}", True),
        ("v_{plus}", "v_{+}", False),
        # A subscript the parser rejects still names what it holds.
        ("s_{2\\left(\\theta,\\phi\\right)}", "\\phi", True),
    ],
)
def test_depends_on(rhs, param, expected):
    assert depends_on(rhs, param) is expected


@pytest.mark.parametrize(
    ("latex", "name"),
    [
        ("v_{\\theta x}", "v_thetax"),
        ("v_{\\alpha_{\\beta}}", "v_alpha_beta"),
        ("t_{\\operatorname{max}}", "t_max"),
        ("c_{\\cos t}", "c_cost"),
        ("v_{+}", "v_$plus"),
        ("v_+", "v_$plus"),
        ("v_{-}", "v_$minus"),
    ],
)
def test_symbol_text_joins_a_subscript_as_the_parser_does(latex, name):
    assert symbol_text(latex) == name


@pytest.mark.parametrize("samples", ["10", "", "\\left[[1,2\\right]"])
def test_unusable_vector_field_samples_fall_back_with_an_error(samples):
    migrator = ItemMigrator()
    assert migrator.vector_field_samples(samples) == ("10", "10", "5")
    assert [i.severity for i in migrator.log.issues()] == [Severity.ERROR]


def test_pdiff_is_rewritten_in_expressions_but_not_text():
    migrator = ItemMigrator()
    pdiff = "\\operatorname{pdiff}"
    description = f"Try {pdiff}\\left(F,z,1\\right)"
    item = migrator.translate_item(
        {
            "type": "VARIABLE",
            "name": "a",
            "value": f"{pdiff}\\left(F,z,1\\right)+{pdiff}\\left(\\right)",
            "description": description,
        },
        "some-id",
    )
    assert isinstance(item, VariableItem)
    assert item.properties.value.rhs == (
        f"\\frac{{\\partial F\\left(z\\right)}}{{\\partial z}}+{pdiff}\\left(\\right)"
    )
    assert item.properties.description == description
    assert [(i.severity, i.message) for i in migrator.log.issues()] == [
        (
            Severity.WARNING,
            (
                "some-id: Kept pdiff in value, which math3d-next can't express: "
                f"{pdiff}\\left(\\right)"
            ),
        )
    ]


def test_mathjs3_forms_are_rewritten_in_expressions_but_not_text():
    migrator = ItemMigrator()
    description = "Try w.re"
    item = migrator.translate_item(
        {"type": "VARIABLE", "name": "a", "value": "w.re", "description": description},
        "some-id",
    )
    assert isinstance(item, VariableItem)
    assert item.properties.value.rhs == "\\operatorname{re}\\left(w\\right)"
    assert item.properties.description == description


def test_dot_and_cross_are_rewritten_in_expressions_but_not_text():
    migrator = ItemMigrator()
    description = "Try a|b"
    item = migrator.translate_item(
        {
            "type": "VARIABLE",
            "name": "a",
            "value": "\\left[a|b,|z|\\right]",
            "description": description,
        },
        "some-id",
    )
    assert isinstance(item, VariableItem)
    assert item.properties.value.rhs == "\\left[a\\cdot b,|z|\\right]"
    assert item.properties.description == description
    assert [(i.severity, i.message) for i in migrator.log.issues()] == [
        (
            Severity.WARNING,
            "some-id: Kept | or \\& in value, with no clear dot or cross reading: |z|",
        )
    ]


def test_plain_brackets_are_fenced_in_expressions_but_not_text():
    migrator = ItemMigrator()
    description = "Try [1,2]"
    item = migrator.translate_item(
        {"type": "VARIABLE", "name": "a", "value": "[1,2]", "description": description},
        "some-id",
    )
    assert isinstance(item, VariableItem)
    assert item.properties.value.rhs == "\\left[1,2\\right]"
    assert item.properties.description == description


def test_parentheses_are_fenced_and_scripts_joined_in_expressions_but_not_text():
    migrator = ItemMigrator()
    description = "f(x)"
    item = migrator.translate_item(
        {
            "type": "VARIABLE",
            "name": "x_{a}_b",
            "value": "t^{a}^(2)",
            "description": description,
        },
        "some-id",
    )
    assert isinstance(item, VariableItem)
    assert item.properties.value.lhs == "x_{a_{b}}"
    assert item.properties.value.rhs == "t^{\\left(a\\right)^{\\left(2\\right)}}"
    assert item.properties.description == description


@pytest.mark.parametrize(
    "body",
    [
        r"0.23+3\cdot\operatorname{mod}(u,1)",
        r"\operatorname{mod}(u,1)\cdot(v, 1)",
        r"\operatorname{mod}(u+v,0.4)",
    ],
)
def test_wrapped_at_one_wraps(body):
    assert wrapped_at_one(body) == rf"\operatorname{{mod}}\left({body}, 1\right)"


@pytest.mark.parametrize(
    "body",
    [
        "mod(u, 1)",
        r"\operatorname{mod}\left(u,\ 1\right)",
        r"\operatorname{mod}(g\left(u,v\right),1)",
        r"\ ",
    ],
)
def test_wrapped_at_one_keeps_a_blank_body_or_a_mod_one_call(body):
    assert wrapped_at_one(body) == body


HUGE = "64" + "0" * 99


@pytest.mark.parametrize(
    ("legacy", "props", "kind"),
    [
        ({"type": "PARAMETRIC_CURVE", "samples": "20000\\ "}, ["samples1"], "curve"),
        (
            {"type": "EXPLICIT_SURFACE", "uSamples": HUGE, "vSamples": HUGE},
            ["samples1", "samples2"],
            "surface",
        ),
        (
            {"type": "IMPLICIT_SURFACE", "samples": "300"},
            ["samples"],
            "implicit_surface",
        ),
        (
            {"type": "VECTOR_FIELD", "samples": "[200, 2, 5]"},
            ["samples1"],
            "vector_field",
        ),
    ],
)
def test_literal_sample_count_above_its_kind_cap_becomes_the_cap(legacy, props, kind):
    item = ItemMigrator().translate_item(legacy, "some-id")
    for prop in props:
        assert getattr(item.properties, prop) == str(MAX_SAMPLES[kind])


@pytest.mark.parametrize("count", ["64\\ ", "2^{11}"])
def test_sample_count_within_the_cap_or_computed_is_kept(count):
    assert capped_samples(count, 1024) == count
