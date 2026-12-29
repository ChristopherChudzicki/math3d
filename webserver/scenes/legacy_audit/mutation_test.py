"""The audit must catch translator bugs: inject known ones and check each is flagged.

`_rehydrate` reproduces math3d-react's rehydrate (client/src/store/hydration.js),
which is plain object merging over defaultSettings and initialState, so these
tests can run without math3d-react. The real audit uses math3d-react's own code.
"""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from scenes.legacy_audit import expected
from scenes.legacy_audit.compare import SceneResult, compare_scene
from scenes.legacy_audit.report import RENDER
from scenes.legacy_scene_utils import (
    constants,
    e_numbers,
    math_grammar,
    migrate_scene,
    primes,
    reserved_names,
)
from scenes.legacy_scene_utils.translate import ItemMigrator
from scenes.management.commands.export_legacy_audit import export_line
from scenes.models import LegacyScene

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "react_defaults.json").read_text()
)
DEFAULTS = FIXTURE["defaultSettings"]
INITIAL = FIXTURE["initialState"]

DEHYDRATED = {
    "metadata": {"title": "t", "creationDate": '"2020-01-01T00:00:00Z"'},
    "sortableTree": {
        "root": ["f"],
        "f": ["s", "p", "v", "slider", "w", "q", "c", "k", "n", "h", "e", "g"],
    },
    "folders": {"f": {"description": "Mine"}},
    "mathGraphics": {
        "s": {
            "type": "EXPLICIT_SURFACE",
            "rangeU": "\\left[-1,\\ 3\\right]",
            "rangeV": "\\left[0,\\ 2\\right]",
        },
        "p": {
            "type": "POINT",
            "labelVisible": True,
            "color": "#ff0000",
            "coords": "c\\left[1\\right]",
            "size": "\\operatorname{pdiff}\\left(g,a,1\\right)",
            "opacity": "u|v",
        },
        "v": {"type": "VECTOR_FIELD", "samples": "[4, 6, 8]"},
        # Reads a variable named after a built-in, which the translator renames.
        "q": {"type": "POINT", "coords": "\\left[\\sec,0,0\\right]"},
        # A parameter named after a built-in, renamed within its function.
        "c": {"type": "PARAMETRIC_CURVE", "expr": "_f(\\max)=\\left[\\max,0,0\\right]"},
        # math3d-react's mathjs constant, which the translator writes as \pi.
        "k": {"type": "POINT", "coords": "\\left[PI,0,0\\right]"},
        # Primes math3d-react read as no-ops, which the translator drops.
        "n": {"type": "PARAMETRIC_CURVE", "expr": "_f(t)=\\left[t',1',0\\right]"},
        # math3d-react's golden ratio, which the translator defines.
        "g": {"type": "POINT", "coords": "\\left[\\phi,0,0\\right]"},
        "axis-x": {"type": "AXIS", "max": "10"},
    },
    "mathSymbols": {
        "slider": {"type": "VARIABLE_SLIDER", "name": "a", "value": "2e12"},
        "w": {"type": "VARIABLE", "name": "\\sec", "value": "3"},
        # A left side's parentheses, which only the grammar rewrite fences.
        "h": {"type": "VARIABLE", "name": "h(t)", "value": "t"},
        "e": {"type": "VARIABLE", "name": "E", "value": "2e-11x"},
    },
    "sliderValues": {"slider": 2},
}


def _rehydrate(dehydrated: dict) -> dict:
    def merge(saved: dict, initial: dict, folders: bool = False) -> dict:
        combined = {**initial, **saved}
        return {
            key: {
                **DEFAULTS["FOLDER" if folders else item["type"]],
                **initial.get(key, {}),
                **item,
            }
            for key, item in combined.items()
        }

    tree = {
        **{
            k: v
            for k, v in INITIAL["sortableTree"].items()
            if k in ("setup", "cameraFolder", "axes")
        },
        **dehydrated["sortableTree"],
    }
    empty_folders: dict[str, dict] = {folder_id: {} for folder_id in tree["root"]}
    return {
        "key": "k",
        "mathGraphics": merge(dehydrated["mathGraphics"], INITIAL["mathGraphics"]),
        "mathSymbols": merge(dehydrated["mathSymbols"], INITIAL["mathSymbols"]),
        "folders": merge(
            {**empty_folders, **dehydrated["folders"]}, INITIAL["folders"], folders=True
        ),
        "sortableTree": tree,
        "sliderValues": dehydrated["sliderValues"],
        "metadata": dehydrated["metadata"],
        "legacy_broken": [],
    }


def _compare() -> SceneResult:
    exported = export_line(LegacyScene(key="k", dehydrated=DEHYDRATED))
    return compare_scene(exported, _rehydrate(DEHYDRATED), DEFAULTS, expected)


def _mismatches() -> set[tuple[str, str]]:
    return {
        (c.item_id, c.path) for c in _compare().comparisons if c.outcome == "mismatch"
    }


@pytest.fixture
def accept_any_math(monkeypatch):
    """Let the translator give math outside the grammar, which it otherwise
    refuses the scene for: skipping these rewrites leaves some."""
    monkeypatch.setattr(migrate_scene, "validate_items", lambda items: None)


def _swap_domain(props):
    props.domain.items.reverse()


def _flip_label(props):
    props.labelVisible = "false" if props.labelVisible == "true" else "true"


def _wrong_samples(props):
    props.samples1 = "99"


def _wrong_slider(props):
    props.value.rhs = props.value.rhs + "+1"


def _drop_axis_max(props):
    props.max = "+5"


MUTATIONS = [
    ("translate_explicit_surface", _swap_domain, ("s", "domain.items.0.rhs")),
    ("translate_point", _flip_label, ("p", "labelVisible")),
    ("translate_vector_field", _wrong_samples, ("v", "samples1")),
    ("translate_variable_slider", _wrong_slider, ("slider", "value.rhs")),
    ("translate_axis", _drop_axis_max, ("axis-x", "max")),
]


@pytest.mark.parametrize(("method", "mutate", "flagged"), MUTATIONS)
def test_injected_translator_bug_is_flagged(monkeypatch, method, mutate, flagged):
    assert flagged not in _mismatches()
    original = getattr(ItemMigrator, method)

    def mutated(self, props):
        out = original(self, props)
        mutate(out)
        return out

    monkeypatch.setattr(ItemMigrator, method, mutated)
    assert flagged in _mismatches()


@pytest.mark.parametrize(
    ("method", "flagged"),
    [("rewrite_pdiff", ("p", "size")), ("rewrite_operators", ("p", "opacity"))],
)
@pytest.mark.usefixtures("accept_any_math")
def test_a_skipped_rewrite_is_flagged(monkeypatch, method, flagged):
    assert flagged not in _mismatches()
    monkeypatch.setattr(ItemMigrator, method, lambda self, props: props)
    assert flagged in _mismatches()


def test_a_skipped_rename_is_flagged(monkeypatch):
    renamed = {("w", "value.lhs"), ("q", "coords"), ("c", "expr.params.0")}
    assert not renamed & _mismatches()
    monkeypatch.setattr(reserved_names, "rename_items", lambda items, plan: items)
    assert renamed <= _mismatches()


def test_a_skipped_constant_rewrite_is_flagged(monkeypatch):
    assert ("k", "coords") not in _mismatches()
    monkeypatch.setattr(constants, "rewrite_scene", lambda items: items)
    assert ("k", "coords") in _mismatches()


@pytest.mark.usefixtures("accept_any_math")
def test_a_skipped_prime_rewrite_is_flagged(monkeypatch):
    assert ("n", "expr.rhs") not in _mismatches()
    monkeypatch.setattr(primes, "rewrite_properties", lambda properties: properties)
    assert ("n", "expr.rhs") in _mismatches()


@pytest.mark.usefixtures("accept_any_math")
def test_a_skipped_grammar_rewrite_is_flagged(monkeypatch):
    assert ("h", "value.lhs") not in _mismatches()
    monkeypatch.setattr(math_grammar, "rewrite_scene", lambda items: items)
    assert ("h", "value.lhs") in _mismatches()


def test_a_skipped_e_number_rewrite_is_flagged(monkeypatch):
    assert ("e", "value.rhs") not in _mismatches()
    monkeypatch.setattr(e_numbers, "rewrite_scene", lambda items: items)
    assert ("e", "value.rhs") in _mismatches()


def test_a_skipped_golden_ratio_is_flagged(monkeypatch):
    result = _compare()
    assert (result.item_failures, result.order_failures) == ([], [])
    assert "golden_ratio_defined" in result.flags
    # Replaced in the translator only: patching `golden_ratio.define` would
    # disable the audit's check too.
    skipped = SimpleNamespace(define=lambda items, order: (items, order))
    monkeypatch.setattr(migrate_scene, "golden_ratio", skipped)
    assert _compare().clusters(RENDER) == {"item|golden_ratio|VARIABLE"}
