import dataclasses
from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

import pytest

from scenes.legacy_audit.compare import compare_scene
from scenes.legacy_audit.report import RENDER
from scenes.legacy_scene_utils.reserved_names import Renames


@dataclass(frozen=True)
class NeedsEval:
    reason: str


@dataclass(frozen=True)
class Expectation:
    path: str
    value: Any
    severity: str
    source: str
    params: tuple[str, ...] = ()
    definition: bool = False


def _point(item, ctx):
    return [
        Expectation("color", item["color"], "render", "color"),
        Expectation("description", item["description"], "editor", "description"),
        Expectation(
            "size",
            NeedsEval("test") if item["size"] == "2\\pi" else item["size"],
            "render",
            "size",
        ),
    ]


def _folder(item, ctx):
    return [Expectation("description", item["description"], "editor", "description")]


TABLE = SimpleNamespace(
    NeedsEval=NeedsEval,
    Context=lambda **kwargs: SimpleNamespace(**kwargs),
    EXPECTATIONS={"POINT": _point, "FOLDER": _folder},
    LEGACY_TYPE_TO_NEXT_TYPE={"POINT": "POINT", "FOLDER": "FOLDER"},
    is_math=lambda source: source == "size",
)
DEFAULTS = {
    "POINT": {
        "type": "POINT",
        "color": "#3090FF",
        "description": "Point",
        "size": "16",
    },
    "FOLDER": {"description": "Folder"},
}


def _scene(point, migrated_point, *, migrated_extra=(), tree=None) -> tuple[dict, dict]:
    tree = tree or {"setup": [], "root": ["f"], "f": ["p"]}
    rehydrated = {
        "key": "k",
        "mathGraphics": {"p": {"type": "POINT", **point}},
        "mathSymbols": {},
        "folders": {"f": {"description": "Folder"}},
        "sortableTree": tree,
        "sliderValues": {},
        "legacy_broken": [],
    }
    order = {k: v for k, v in tree.items() if k != "root"} | {"main": tree["root"]}
    exported = {
        "key": "k",
        "times_accessed": 3,
        "dehydrated": {
            "mathGraphics": {"p": {"type": "POINT", "color": point["color"]}}
        },
        "migrate_error": None,
        "migrated": {
            "items": [
                {"id": "f", "type": "FOLDER", "properties": {"description": "Folder"}},
                {"id": "p", "type": "POINT", "properties": migrated_point},
                *migrated_extra,
            ],
            "item_order": order,
            "title": "",
            "creation_date": None,
            "renames": dataclasses.asdict(Renames()),
        },
    }
    return exported, rehydrated


POINT = {"color": "red", "description": "Point", "size": "16"}


def _outcomes(result):
    return {c.path: c.outcome for c in result.comparisons if c.item_id == "p"}


def test_matching_translation_is_clean():
    result = compare_scene(*_scene(POINT, {**POINT, "size": "16"}), DEFAULTS, TABLE)
    assert _outcomes(result) == {
        "color": "match",
        "description": "match",
        "size": "match",
    }
    assert result.clusters(RENDER) == set()
    assert "golden_ratio_defined" not in result.flags


def test_render_mismatch_is_unclean_and_records_whether_legacy_value_was_default():
    result = compare_scene(*_scene(POINT, {**POINT, "color": "blue"}), DEFAULTS, TABLE)
    assert _outcomes(result)["color"] == "mismatch"
    assert result.clusters(RENDER) == {"mismatch|POINT|color|color|legacy-custom"}


def test_editor_mismatch_does_not_affect_render_clean():
    result = compare_scene(
        *_scene(POINT, {**POINT, "description": "Other"}), DEFAULTS, TABLE
    )
    assert _outcomes(result)["description"] == "mismatch"
    assert result.clusters(RENDER) == set()


@pytest.mark.parametrize(
    ("source", "translated", "normalization"),
    [
        (
            "\\operatorname{pdiff}\\left(f,x,1\\right)",
            "\\frac{\\partial f\\left(x\\right)}{\\partial x}",
            "pdiff_rewrite",
        ),
        ("u|v", "u\\cdot v", "operator_rewrite"),
        ("z=x^2", "x^2", "definition_rewrite"),
        ("u|v", "u\\cdot\\ v", "operator_rewrite+latex_whitespace"),
        (
            "\\operatorname{pdiff}\\left(f,x,1\\right)|v",
            "\\left(\\frac{\\partial f\\left(x\\right)}{\\partial x}\\right)\\cdot v",
            "pdiff_rewrite+operator_rewrite",
        ),
    ],
)
def test_an_expression_must_arrive_rewritten_and_text_never(
    source, translated, normalization
):
    point = {**POINT, "size": source, "description": source}
    rewritten = {**point, "size": translated}
    result = compare_scene(*_scene(point, rewritten), DEFAULTS, TABLE)
    [size] = [c for c in result.comparisons if c.path == "size"]
    assert (size.outcome, size.normalization) == ("match_normalized", normalization)
    assert _outcomes(result)["description"] == "match"
    unrewritten = compare_scene(*_scene(point, point), DEFAULTS, TABLE)
    assert _outcomes(unrewritten)["size"] == "mismatch"
    text_rewritten = {**rewritten, "description": translated}
    result = compare_scene(*_scene(point, text_rewritten), DEFAULTS, TABLE)
    assert _outcomes(result)["description"] == "mismatch"


def test_a_name_arrives_with_the_ascii_and_mathquill_rewrites_alone():
    def point(item, ctx):
        return [Expectation("name", item["name"], "render", "name")]

    table = SimpleNamespace(
        **{**vars(TABLE), "EXPECTATIONS": {"POINT": point, "FOLDER": _folder}}
    )
    legacy = {**POINT, "name": "θ|v_uf"}

    def comparison(name):
        scene = _scene(legacy, {**POINT, "name": name})
        result = compare_scene(*scene, DEFAULTS, table)
        [found] = [c for c in result.comparisons if c.path == "name"]
        return found.outcome, found.normalization

    assert comparison("\\theta|v_{uf}") == (
        "match_normalized",
        "ascii_rewrite+mathquill_rewrite",
    )
    assert comparison("\\theta\\cdot v_{uf}")[0] == "mismatch"


def test_needs_eval_and_missing_target_field():
    scene = _scene({**POINT, "size": "2\\pi"}, {"color": "red", "description": "Point"})
    result = compare_scene(*scene, DEFAULTS, TABLE)
    assert _outcomes(result)["size"] == "needs_eval"
    scene = _scene(POINT, {"color": "red", "description": "Point"})
    assert _outcomes(compare_scene(*scene, DEFAULTS, TABLE))["size"] == "mismatch"


def test_unknown_property_is_recorded_without_comparing_it():
    result = compare_scene(*_scene({**POINT, "samples": "5"}, POINT), DEFAULTS, TABLE)
    assert result.unknown_properties == [("POINT", "samples")]


def test_property_from_initial_state_is_not_unknown():
    scene = _scene({**POINT, "axes": "yz"}, POINT)
    result = compare_scene(*scene, DEFAULTS, TABLE, {"p": {"axes": "yz"}})
    assert result.unknown_properties == []


def test_extra_shown_item_and_folder_membership_change_are_render_failures():
    extra = {"id": "q", "type": "POINT", "properties": POINT}
    exported, rehydrated = _scene(POINT, POINT, migrated_extra=[extra])
    exported["migrated"]["item_order"]["f"] = ["p", "q"]
    result = compare_scene(exported, rehydrated, DEFAULTS, TABLE)
    assert ("extra", "POINT", "q", "render") in result.item_failures
    assert ("membership", "render") in result.order_failures


def test_translation_crash_is_its_own_cluster():
    exported, rehydrated = _scene(POINT, POINT)
    exported["migrate_error"] = {
        "type": "TypeError",
        "message": "got an unexpected keyword argument 'samples'",
    }
    exported["migrated"] = None
    result = compare_scene(exported, rehydrated, DEFAULTS, TABLE)
    assert result.clusters(RENDER) == {
        "crash|TypeError: got an unexpected keyword argument '…'"
    }
