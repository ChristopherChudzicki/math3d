from importlib import import_module

import pytest
from django.db import connection

from scenes.factories import SceneFactory
from scenes.models import Scene

migration = import_module("scenes.migrations.0034_drop_z_order")


def _items(**z_order) -> list:
    return [
        {"id": "f", "type": "FOLDER", "properties": {"description": "F"}},
        {"id": "p", "type": "POINT", "properties": {"zIndex": "1", **z_order}},
        {"id": "a", "type": "AXIS", "properties": {"zIndex": "0", **z_order}},
    ]


def _stored(items: list, is_legacy=False) -> Scene:
    scene = SceneFactory.create()
    # Bypasses the items validator, which wants every property.
    Scene.objects.filter(pk=scene.pk).update(items=items, is_legacy=is_legacy)
    return scene


@pytest.mark.django_db
def test_drops_z_order_from_every_scene_and_back():
    empty = _stored([])
    scenes = [
        _stored(_items(zOrder="3")),
        _stored(_items(zOrder="")),
        _stored(_items(zOrder=""), is_legacy=True),
    ]

    def read() -> list:
        return [Scene.objects.get(pk=scene.pk).items for scene in [empty, *scenes]]

    with connection.cursor() as cursor:
        cursor.execute(migration.FORWARDS)
        assert read() == [[], *[_items()] * 3]
        cursor.execute(migration.BACKWARDS)
        assert read() == [[], *[_items(zOrder="")] * 3]
