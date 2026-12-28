import signal
import threading
import time

import pytest

from scenes.legacy_scene_utils.migrate_scene import (
    FLAT_AXIS_SCALE,
    parse_value,
    time_limit,
    translate_legacy_scene,
)
from scenes.legacy_scene_utils.reserved_names import Renames


def _dehydrated(graphics=None, folders=None, symbols=None):
    return {
        "metadata": {"title": "t", "creationDate": '"2020-01-01T00:00:00Z"'},
        "sortableTree": {"root": ["main"], "main": []},
        "folders": folders or {},
        "mathGraphics": graphics or {},
        "mathSymbols": symbols or {},
        "sliderValues": {},
    }


def _items(translated):
    return {item["id"]: item["properties"] for item in translated.items}


def test_a_defined_built_in_name_is_renamed_and_noted():
    translated = translate_legacy_scene(
        _dehydrated(symbols={"v": {"type": "VARIABLE", "name": "\\sec", "value": "5"}})
    )
    assert _items(translated)["v"]["value"]["lhs"] == "\\operatorname{Sec}"
    assert translated.renames == Renames(scene={"sec": "Sec"})
    assert [issue.message for issue in translated.issues] == [
        "scene: Renamed sec to Sec: sec is a built-in function."
    ]


def test_an_undefined_mathjs_constant_is_rewritten():
    translated = translate_legacy_scene(
        _dehydrated(symbols={"v": {"type": "VARIABLE", "name": "a", "value": "PI"}})
    )
    assert _items(translated)["v"]["value"]["rhs"] == "\\pi"


def test_an_undefined_phi_is_defined():
    translated = translate_legacy_scene(
        _dehydrated(symbols={"v": {"type": "VARIABLE", "name": "a", "value": "\\phi"}})
    )
    folder_id = translated.item_order["main"][-1]
    [variable_id] = translated.item_order[folder_id]
    assert _items(translated)[variable_id]["value"]["lhs"] == "\\phi"


def test_math_ends_in_the_stored_form():
    translated = translate_legacy_scene(
        _dehydrated(
            symbols={"v": {"type": "VARIABLE", "name": "f(x, y)", "value": "PI +x"}}
        )
    )
    assert _items(translated)["v"]["value"] == {
        "type": "assignment",
        "lhs": "f\\left(x,y\\right)",
        # The space follows a command only once `PI` is `\pi`.
        "rhs": "\\pi+x",
    }


def test_numbers_the_translator_writes_have_no_exponent():
    translated = translate_legacy_scene(
        _dehydrated(
            graphics={"camera": {"type": "CAMERA", "relativePosition": [2e-5, -2, 1]}},
            symbols={"T": {"type": "VARIABLE_SLIDER", "name": "T", "value": 4.4e-16}},
        )
    )
    items = _items(translated)
    assert items["camera"]["position"] == "\\left[0.00002,-2.0,2.0\\right]"
    assert items["T"]["value"]["rhs"] == "0.00000000000000044"


def test_customized_default_grid_keeps_its_axes_and_visibility():
    # math3d-react saves a built-in item as a diff against its initial state,
    # so a recolored yz grid is stored without `axes` or `visible`.
    translated = translate_legacy_scene(
        _dehydrated(graphics={"grid-yz": {"type": "GRID", "color": "red"}})
    )
    grid = _items(translated)["grid-yz"]
    assert (grid["axes"], grid["visible"], grid["color"]) == ("yz", False, "red")


@pytest.mark.parametrize(
    ("item_id", "saved_visible", "shown"),
    [("grid-yz", True, False), ("grid-xy", False, True)],
)
def test_default_grid_with_a_blank_calculated_visibility_shows_as_initially(
    item_id, saved_visible, shown
):
    saved = {
        "type": "GRID",
        "visible": saved_visible,
        "useCalculatedVisibility": True,
        "calculatedVisibility": "",
    }
    translated = translate_legacy_scene(_dehydrated(graphics={item_id: saved}))
    grid = _items(translated)[item_id]
    assert (grid["visible"], grid["useCalculatedVisibility"]) == (shown, False)


def test_customized_default_z_axis_keeps_its_label_and_scale():
    translated = translate_legacy_scene(
        _dehydrated(graphics={"axis-z": {"type": "AXIS", "color": "red"}})
    )
    axis = _items(translated)["axis-z"]
    assert (axis["axis"], axis["label"], axis["scale"]) == ("z", "z", "1/2")


def test_partially_saved_default_folder_keeps_its_description():
    translated = translate_legacy_scene(
        _dehydrated(folders={"axes": {"isCollapsed": True}})
    )
    folder = _items(translated)["axes"]
    assert (folder["description"], folder["isCollapsed"]) == ("Axes and Grids", "true")


def test_camera_is_scaled_by_the_scenes_axis_scales():
    translated = translate_legacy_scene(
        _dehydrated(
            graphics={
                "axis-x": {"type": "AXIS", "scale": "2"},
                "axis-z": {"type": "AXIS", "scale": "\\frac{1}{4}"},
                "camera": {
                    "type": "CAMERA",
                    "relativePosition": [2, -2, 1],
                    "relativeLookAt": [0, 0, 0],
                },
            }
        )
    )
    assert _items(translated)["camera"]["position"] == "\\left[1.0,-2.0,4.0\\right]"


def test_negative_axis_scale_keeps_its_sign():
    # math3d-react saved world coordinates; math3d-next multiplies the stored
    # position by the signed scale.
    translated = translate_legacy_scene(
        _dehydrated(
            graphics={
                "axis-z": {"type": "AXIS", "scale": "-0.5"},
                "camera": {"type": "CAMERA", "relativePosition": [3, -3, 2]},
            }
        )
    )
    assert _items(translated)["camera"]["position"] == "\\left[3.0,-3.0,-4.0\\right]"
    assert translated.issues == []


def _camera_position(x_scale: str):
    translated = translate_legacy_scene(
        _dehydrated(
            graphics={
                "axis-x": {"type": "AXIS", "scale": x_scale},
                "camera": {"type": "CAMERA", "relativePosition": [2, -2, 1]},
            }
        )
    )
    return _items(translated)["camera"]["position"], translated.issues


def test_symbolic_axis_scale_divides_the_camera_as_an_expression():
    assert _camera_position("x_{s}") == (
        "\\left[\\frac{2}{x_{s}},-2.0,2.0\\right]",
        [],
    )


def test_blank_axis_scale_is_one():
    assert _camera_position("\\ ") == ("\\left[2.0,-2.0,2.0\\right]", [])


def test_zero_axis_scale_becomes_flat_and_divides_the_camera():
    translated = translate_legacy_scene(
        _dehydrated(
            graphics={
                "axis-z": {"type": "AXIS", "scale": "\\frac{0}{1}"},
                "camera": {"type": "CAMERA", "relativePosition": [2, -2, 0.7]},
            }
        )
    )
    items = _items(translated)
    assert items["axis-z"]["scale"] == FLAT_AXIS_SCALE
    assert items["camera"]["position"] == "\\left[2.0,-2.0,716.8\\right]"
    assert translated.issues == []


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2", 2.0),
        ("1/2", 0.5),
        ("\\frac{1}{4}", 0.25),
        ("-\\frac{1}{4}", -0.25),
        ("1\\ ", 1.0),
        ("x_{s}", 7.0),
        ("inf", 7.0),
    ],
)
def test_parse_value(value, expected):
    assert parse_value(value, 7.0) == expected


def test_time_limit_restores_the_previous_handler_and_disarms_its_timer():
    def previous(signum, frame):
        pass

    original = signal.signal(signal.SIGALRM, previous)
    try:
        with time_limit(5):
            pass
        assert signal.getsignal(signal.SIGALRM) is previous
        assert signal.getitimer(signal.ITIMER_REAL) == (0.0, 0.0)
    finally:
        signal.signal(signal.SIGALRM, original)


def test_time_limit_leaves_an_armed_timer_alone():
    original = signal.signal(signal.SIGALRM, signal.SIG_IGN)
    signal.setitimer(signal.ITIMER_REAL, 60)
    try:
        with time_limit(0.01):
            time.sleep(0.05)
        assert signal.getitimer(signal.ITIMER_REAL)[0] > 0
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, original)


def test_time_limit_does_not_apply_off_the_main_thread():
    errors: list[BaseException] = []

    def run():
        try:
            with time_limit(0.01):
                time.sleep(0.05)
        except BaseException as e:  # noqa: BLE001 — surfaced by the assert below
            errors.append(e)

    thread = threading.Thread(target=run)
    thread.start()
    thread.join()
    assert errors == []
