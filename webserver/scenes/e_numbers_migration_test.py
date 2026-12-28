from importlib import import_module

import pytest
from django.apps import apps

from scenes.factories import SceneFactory
from scenes.models import Scene

migration = import_module("scenes.migrations.0033_e_numbers")


def _items(position: str, value: str, coords: str, bound: str) -> list:
    """Items with a number in each kind of stored value."""
    slider = {"type": "assignment", "lhs": "T", "rhs": value}
    limits = {"type": "array", "items": ["0", bound]}
    domain = {"type": "array", "items": [{"type": "expr", "expr": bound}]}
    properties = {
        "CAMERA": {"position": position},
        "VARIABLE_SLIDER": {"value": slider, "range": limits},
        "PARAMETRIC_CURVE": {
            # Read as math, it would become `#0ff`.
            "color": "#00e5ff",
            "expr": {"type": "function", "params": ["t"], "rhs": coords},
            "domain": domain,
        },
    }
    return [{"id": k, "type": k, "properties": v} for k, v in properties.items()]


def _stored(is_legacy=False) -> Scene:
    scene = SceneFactory.create()
    items = _items("[1.23456789e-05,3e-12,1]", "4e-16", "[t,2e-9t,r1E1]", "1E150")
    # Bypasses the items validator, which wants every property.
    Scene.objects.filter(pk=scene.pk).update(items=items, is_legacy=is_legacy)
    return scene


@pytest.mark.django_db
def test_forwards_rewrites_each_kind_of_value_in_native_scenes(monkeypatch):
    # One full batch, and a last one that isn't.
    monkeypatch.setattr(migration, "BATCH", 2)
    native = [_stored() for _ in range(3)]
    legacy = _stored(is_legacy=True)
    before = Scene.objects.get(pk=legacy.pk).items

    # Twice: it has to be safe to run again.
    migration.forwards(apps, None)
    migration.forwards(apps, None)

    for scene in native:
        assert Scene.objects.get(pk=scene.pk).items == _items(
            "[0.0000123457,0.000000000003,1]",
            "0.0000000000000004",
            "[t,\\left(2\\cdot10^{-9}\\right)t,r1E1]",
            "10^{150}",
        )
    assert Scene.objects.get(pk=legacy.pk).items == before
