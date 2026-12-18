from importlib import import_module

import pytest
from django.apps import apps

from scenes.factories import ExampleSceneFactory, SceneFactory

migration = import_module("scenes.migrations.0030_scene_indexable")


@pytest.mark.django_db
def test_marks_only_examples_indexable():
    example = ExampleSceneFactory.create().scene
    other = SceneFactory.create()

    migration.mark_examples(apps, None)

    example.refresh_from_db()
    other.refresh_from_db()
    assert (example.indexable, other.indexable) == (True, False)
