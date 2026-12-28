import datetime
from unittest import mock

import pytest
from django.core.exceptions import ValidationError
from django.core.management.base import CommandError

from scenes.factories import SceneFactory
from scenes.management.commands.pull_scenes import Command, upsert_scene
from scenes.models import LegacyScene, Scene


@pytest.mark.django_db
@pytest.mark.parametrize("already_pulled", [False, True])
def test_upsert_scene_keeps_source_dates(already_pulled):
    source = SceneFactory.build(
        created_date=datetime.datetime(2019, 1, 2, tzinfo=datetime.UTC),
        modified_date=datetime.datetime(2020, 3, 4, tzinfo=datetime.UTC),
        content_modified_date=datetime.datetime(2020, 5, 6, tzinfo=datetime.UTC),
        last_accessed=datetime.datetime(2021, 7, 8, tzinfo=datetime.UTC),
    )
    if already_pulled:
        SceneFactory.create(key=source.key)
    assert upsert_scene(source) is True
    pulled = Scene.objects.get(key=source.key)
    assert pulled.created_date == source.created_date
    assert pulled.modified_date == source.modified_date
    assert pulled.content_modified_date == source.content_modified_date
    assert pulled.last_accessed == source.last_accessed


@pytest.mark.django_db
def test_fetch_legacy_scenes_does_not_restamp_last_accessed():
    last_accessed = datetime.datetime(2021, 7, 8, tzinfo=datetime.UTC)
    legacy = LegacyScene.objects.create(dehydrated={})
    LegacyScene.objects.update(last_accessed=last_accessed)
    # The source here is the same database, so every row is written over itself.
    Command().fetch_legacy_scenes("default", chunk_size=500)
    legacy.refresh_from_db()
    assert legacy.last_accessed == last_accessed


@pytest.mark.django_db
def test_upsert_scene_skips_invalid_key():
    source = SceneFactory.build(key="a")
    assert upsert_scene(source) is False
    assert not Scene.objects.filter(key="a").exists()


@pytest.mark.django_db
def test_upsert_scene_raises_on_invalid_items():
    """A valid key with invalid items must fail loudly, not be mistaken for an
    invalid-key skip."""
    source = SceneFactory.build(items=[{"unexpected": "shape"}])
    with pytest.raises(ValidationError):
        upsert_scene(source)
    assert not Scene.objects.filter(key=source.key).exists()


def test_handle_runs_legacy_pull_then_reports_skips():
    """An invalid key in the source must not abort the legacy-scene pull; the
    skip is reported only after both fetch steps complete."""
    cmd = Command()
    with (
        mock.patch.object(cmd, "fetch_scenes", return_value=["app"]) as fetch_scenes,
        mock.patch.object(cmd, "fetch_legacy_scenes") as fetch_legacy,
        pytest.raises(CommandError, match="invalid keys"),
    ):
        cmd.handle(database_url="postgres://u:p@localhost:5432/db", chunk_size=500)
    fetch_scenes.assert_called_once()
    fetch_legacy.assert_called_once()
