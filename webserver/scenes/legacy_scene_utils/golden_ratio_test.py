import pytest

from scenes.legacy_scene_utils.golden_ratio import define

ORDER = {"main": ["f"], "f": ["a"]}


def _variable(lhs: str, rhs: str) -> dict:
    return {
        "id": lhs,
        "type": "VARIABLE",
        "properties": {"value": {"type": "assignment", "lhs": lhs, "rhs": rhs}},
    }


def _curve(param: str, rhs: str) -> dict:
    return {
        "id": "c",
        "type": "PARAMETRIC_CURVE",
        "properties": {
            "expr": {"type": "function", "params": [param], "rhs": rhs},
        },
    }


def test_a_scene_that_reads_phi_undefined_gets_it_in_a_last_collapsed_folder():
    items, order = define([_variable("a", "2\\phi")], ORDER)
    assert items[0] == _variable("a", "2\\phi")
    [folder, variable] = items[1:]
    assert folder["type"] == "FOLDER"
    assert folder["properties"]["isCollapsed"] == "true"
    assert variable["properties"]["value"] == {
        "type": "assignment",
        "lhs": "\\phi",
        "rhs": "\\frac{1+\\sqrt{5}}{2}",
    }
    assert order == {
        "main": ["f", folder["id"]],
        "f": ["a"],
        folder["id"]: [variable["id"]],
    }


@pytest.mark.parametrize(
    "items",
    [
        [
            _variable("a", "\\phi\\left(1\\right)"),
            _variable("\\phi\\left(x\\right)", "x"),
        ],
        [_curve("\\phi", "\\left[\\phi,0,0\\right]")],
        # Other names, to the parser: phi1 and phi_2.
        [_variable("a", "\\phi1+\\phi_{2}")],
    ],
)
def test_a_scene_that_reads_no_undefined_phi_is_left_alone(items):
    assert define(items, ORDER) == (items, ORDER)


def test_a_parameter_hides_phi_only_in_its_own_function():
    items = [_curve("\\phi", "\\phi"), _variable("a", "\\phi")]
    assert len(define(items, ORDER)[0]) == 4
