from importlib import import_module

import pytest
from django.apps import apps

from scenes.factories import SceneFactory
from scenes.migrations._0030_math_grammar import rewrite
from scenes.models import Scene

migration = import_module("scenes.migrations.0030_math_grammar")


def _point(coords: str) -> dict:
    return {
        "id": "p",
        "type": "POINT",
        "properties": {"coords": coords, "description": "(1, 2)"},
    }


def _stored(items: list, is_legacy=False) -> Scene:
    scene = SceneFactory.create()
    # Bypasses the items validator, which wants every point property.
    Scene.objects.filter(pk=scene.pk).update(items=items, is_legacy=is_legacy)
    return scene


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        # The space before a letter stays: without it the command is `\pir`.
        ("\\max(a, b)+\\pi +\\pi r", "\\max\\left(a,b\\right)+\\pi+\\pi r"),
        ("\\text{a, (b)}", "\\text{a, (b)}"),
        ("2 * \\pi *x", "2\\cdot\\pi\\cdot x"),
        ("e^(a)", "e^{\\left(a\\right)}"),
        # A `(` and `)` in different cells are no pair.
        (
            "\\begin{cases}(a&b)\\\\(c)&d\\end{cases}",
            "\\begin{cases}(a&b)\\\\\\left(c\\right)&d\\end{cases}",
        ),
    ],
)
def test_the_frozen_rewrite(latex, expected):
    assert rewrite(latex) == expected


@pytest.mark.django_db
def test_forwards_rewrites_native_scenes_only():
    native = _stored([_point("(1, 2)")])
    legacy = _stored([_point("(1, 2)")], is_legacy=True)

    migration.forwards(apps, None)

    assert Scene.objects.get(pk=native.pk).items == [_point("\\left(1,2\\right)")]
    assert Scene.objects.get(pk=legacy.pk).items == [_point("(1, 2)")]


@pytest.mark.django_db
def test_forwards_saves_every_batch(monkeypatch):
    monkeypatch.setattr(migration, "BATCH", 1)
    scenes = [_stored([_point("(1, 2)")]) for _ in range(2)]

    migration.forwards(apps, None)

    for scene in scenes:
        assert Scene.objects.get(pk=scene.pk).items == [_point("\\left(1,2\\right)")]


@pytest.mark.django_db
def test_forwards_rewrites_each_kind_of_stored_value_and_no_plain_text():
    properties = {
        "description": "f(a, b)",
        "label": "(a, b)",
        "coords": "(a, b)",
        "value": {"type": "assignment", "lhs": "f(a, b)", "rhs": "g(a, b)"},
        "expr": {"type": "function", "params": ["\\theta ", "t"], "rhs": "h(t, t)"},
        "domain": {
            "type": "array",
            "items": [{"type": "expr", "expr": "(a, b)"}],
        },
        "range": {"type": "array", "items": ["(a, b)"]},
    }
    scene = _stored([{"id": "i", "type": "VARIABLE", "properties": properties}])

    migration.forwards(apps, None)

    assert Scene.objects.get(pk=scene.pk).items[0]["properties"] == {
        "description": "f(a, b)",
        "label": "(a, b)",
        "coords": "\\left(a,b\\right)",
        "value": {
            "type": "assignment",
            "lhs": "f\\left(a,b\\right)",
            "rhs": "g\\left(a,b\\right)",
        },
        "expr": {
            "type": "function",
            "params": ["\\theta", "t"],
            "rhs": "h\\left(t,t\\right)",
        },
        "domain": {
            "type": "array",
            "items": [{"type": "expr", "expr": "\\left(a,b\\right)"}],
        },
        "range": {"type": "array", "items": ["\\left(a,b\\right)"]},
    }


@pytest.mark.django_db
def test_forwards_changes_nothing_on_a_second_run():
    scene = _stored([_point("(2*a, \\pi r)")])

    migration.forwards(apps, None)
    once = Scene.objects.get(pk=scene.pk).items
    migration.forwards(apps, None)

    assert once == [_point("\\left(2\\cdot a,\\pi r\\right)")]
    assert Scene.objects.get(pk=scene.pk).items == once


@pytest.mark.django_db
def test_0031_applies_both_rewrites_and_drops_the_spaces_they_leave():
    def items(coords, rhs):
        properties = {
            "description": "x ^ 2",
            "coords": coords,
            "expr": {"type": "function", "params": ["x"], "rhs": rhs},
        }
        return [{"id": "p", "type": "POINT", "properties": properties}]

    # `x^10` would be x^1 followed by a 0, so that space stays.
    pasted = items("[1, 2 * a, (a + 1) ^ 2 * 3]", "x ^ 2 + x ^ 10")
    native = _stored(pasted)
    legacy = _stored(pasted, is_legacy=True)

    again = import_module("scenes.migrations.0031_math_grammar_again")
    [operation] = again.Migration.operations
    operation.code(apps, None)

    assert Scene.objects.get(pk=native.pk).items == items(
        "\\left[1,2\\cdot a,\\left(a+1\\right)^2\\cdot3\\right]", "x^2+x^ 10"
    )
    assert Scene.objects.get(pk=legacy.pk).items == pasted
