import json
from pathlib import Path
from unittest import mock

import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection, transaction

from scenes.factories import ExampleSceneFactory, SceneFactory
from scenes.management.commands.render_scenes import CURRENT
from scenes.math_grammar import check_grammar, math_texts
from scenes.models import ExampleScene, Scene
from scenes.screenshots import RenderOutcome
from scenes.seed_scenes import (
    SEED_DIR,
    ExampleRef,
    SeedScene,
    SeedSceneError,
    dump_seed_scene,
    load_seed_scenes,
    read_seed_scene,
    seed_scene_paths,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def qa_path() -> Path:
    return min((SEED_DIR / "qa").glob("*.json"))


@pytest.fixture
def qa_seed(qa_path) -> SeedScene:
    return read_seed_scene(qa_path)


def load_one(seed: SeedScene) -> tuple[Scene, str]:
    [(scene, status)] = load_seed_scenes([seed])
    return scene, status


def test_load_creates_then_reports_unchanged(qa_seed):
    _, first = load_one(qa_seed)
    _, second = load_one(qa_seed)
    assert (first, second) == ("created", "unchanged")


def test_load_updates_by_key(qa_seed):
    created, _ = load_one(qa_seed)
    scene, status = load_one(qa_seed.model_copy(update={"title": "renamed"}))
    assert (scene.pk, status, scene.title) == (created.pk, "updated", "renamed")


def test_load_updates_indexable_alone(qa_seed):
    load_one(qa_seed)
    scene, status = load_one(qa_seed.model_copy(update={"indexable": True}))
    scene.refresh_from_db()
    assert (status, scene.indexable) == ("updated", True)


def test_load_refuses_a_users_scene(qa_seed):
    existing = SceneFactory()
    with pytest.raises(ValidationError, match="not overwriting"):
        load_one(qa_seed.model_copy(update={"key": existing.key}))


def test_load_takes_over_a_legacy_scene(qa_seed):
    existing = SceneFactory(author=None, is_legacy=True)
    scene, status = load_one(qa_seed.model_copy(update={"key": existing.key}))
    assert (status, scene.is_legacy) == ("updated", False)


def test_content_change_moves_the_screenshot_version(qa_seed):
    created, _ = load_one(qa_seed)
    version = created.screenshot_version
    renamed, _ = load_one(qa_seed.model_copy(update={"title": "renamed"}))
    assert renamed.screenshot_version == version
    edited, _ = load_one(qa_seed.model_copy(update={"item_order": {"main": []}}))
    assert edited.screenshot_version > version


def test_example_positions_swap_in_one_load(qa_seed):
    a = qa_seed.model_copy(update={"key": "ex_a", "example": ExampleRef(position=10)})
    b = qa_seed.model_copy(update={"key": "ex_b", "example": ExampleRef(position=20)})
    load_seed_scenes([a, b])
    swapped = [
        a.model_copy(update={"example": ExampleRef(position=20)}),
        b.model_copy(update={"example": ExampleRef(position=10)}),
    ]
    statuses = [status for _, status in load_seed_scenes(swapped)]
    assert statuses == ["updated", "updated"]
    assert [e.scene.key for e in ExampleScene.objects.all()] == ["ex_b", "ex_a"]


def test_dropping_the_example_removes_it_from_the_list(qa_seed):
    load_one(qa_seed.model_copy(update={"example": ExampleRef(position=10)}))
    _, status = load_one(qa_seed)
    assert status == "updated"
    assert not ExampleScene.objects.exists()


def test_load_refuses_a_position_held_by_a_scene_without_a_seed(qa_seed):
    other = ExampleSceneFactory.create(position=10)
    with pytest.raises(ValidationError, match=other.scene.key):
        load_one(qa_seed.model_copy(update={"example": ExampleRef(position=10)}))


@pytest.mark.parametrize(
    "update",
    [{}, {"example": ExampleRef(position=10)}],
    ids=["same key", "same position"],
)
def test_load_refuses_duplicates_across_seeds(qa_seed, update):
    a = qa_seed.model_copy(update={"key": "ex_a", **update})
    b = qa_seed.model_copy(update={"key": "ex_b" if update else "ex_a", **update})
    with pytest.raises(ValidationError, match="share"):
        load_seed_scenes([a, b])
    assert not Scene.objects.filter(key__startswith="ex_").exists()


@pytest.mark.parametrize("path", seed_scene_paths(), ids=lambda p: p.stem)
def test_every_committed_file_round_trips(path):
    scene, _ = load_one(read_seed_scene(path))
    dumped, stored = dump_seed_scene(scene), json.loads(path.read_text())
    assert dumped == stored
    assert list(dumped) == list(stored)


@pytest.mark.parametrize("path", seed_scene_paths(), ids=lambda p: p.stem)
def test_every_math_text_of_a_committed_file_is_in_the_grammar(path):
    refused = [
        (item["id"], field, text)
        for item in json.loads(path.read_text())["items"]
        for field, text in math_texts(item["properties"])
        if check_grammar(text)
    ]
    assert refused == []


@pytest.mark.parametrize("path", seed_scene_paths(), ids=lambda p: p.stem)
def test_surface_color_functions_take_coordinates(path):
    """The round trip can't see a stale colorExpr: the app reinterprets it
    without a migration. Params follow colorExprParams in mathitem-configs."""

    def slot(c: str) -> set[str]:
        return {c, rf"\${c}"}

    for item in json.loads(path.read_text())["items"]:
        props = item["properties"]
        if "colorExpr" not in props:
            continue
        surface, color = props["expr"]["params"], props["colorExpr"]["params"]
        if item["type"] == "EXPLICIT_SURFACE":
            assert color[:2] == surface and color[2] in slot("z"), item["id"]
        else:
            coords = zip(color[:3], "xyz", strict=True)
            assert all(c in slot(name) for c, name in coords), item["id"]
            assert color[3:] == surface, item["id"]


@pytest.mark.parametrize(
    "bad",
    [{"exmaple": {"position": 3}}, {"key": "app"}],
    ids=["unknown field", "invalid key"],
)
def test_read_rejects_a_bad_file_by_name(qa_path, tmp_path, bad):
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(json.loads(qa_path.read_text()) | bad))
    with pytest.raises(SeedSceneError, match="bad.json"):
        read_seed_scene(path)


def test_command_fails_before_writing_on_a_bad_file(qa_path, qa_seed, tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("{}")
    with pytest.raises(CommandError, match="bad.json"):
        call_command("load_seed_scenes", str(qa_path), str(bad))
    assert not Scene.objects.filter(key=qa_seed.key).exists()


def test_command_rolls_back_the_batch_on_a_refused_seed(qa_path, qa_seed, tmp_path):
    existing = SceneFactory()
    refused = tmp_path / "refused.json"
    refused.write_text(
        json.dumps(json.loads(qa_path.read_text()) | {"key": existing.key})
    )
    with pytest.raises(CommandError, match="belongs to a user"):
        call_command("load_seed_scenes", str(qa_path), str(refused))
    assert not Scene.objects.filter(key=qa_seed.key).exists()


def test_command_loads_every_committed_file_by_default():
    call_command("load_seed_scenes")
    keys = {read_seed_scene(path).key for path in seed_scene_paths()}
    assert set(Scene.objects.filter(key__in=keys).values_list("key", flat=True)) == keys


@pytest.fixture
def rendering_on(settings):
    settings.SCREENSHOTS_ORIGIN = "https://s.test"
    settings.RENDER_SECRET = "shh"  # pragma: allowlist secret


@pytest.fixture
def sleep():
    # Patching `time.sleep` itself would also record other threads' calls, such
    # as Sentry's monitor's.
    with mock.patch("scenes.management.commands.render_scenes.time") as time:
        yield time.sleep


@pytest.fixture
def maybe_render():
    """Stands in for the Worker: a scene is current once a request for its
    version was accepted."""
    rendered: set[tuple[str, str]] = set()

    def render(key: str, version: str) -> RenderOutcome:
        rendered.add((key, version))
        return RenderOutcome.NUDGED

    def probe(key: str, version: str) -> str | None:
        return CURRENT if (key, version) in rendered else None

    command = "scenes.management.commands.render_scenes"
    with (
        mock.patch(f"{command}.probe", side_effect=probe),
        mock.patch(f"{command}.maybe_render", side_effect=render) as maybe_render,
    ):
        yield maybe_render


# transaction=True so on_commit hooks fire.
@pytest.mark.django_db(transaction=True)
def test_command_paces_its_render_requests(rendering_on, sleep, maybe_render):
    paths = seed_scene_paths()[:2]
    in_transaction: list[bool] = []
    sleep.side_effect = lambda _: in_transaction.append(connection.in_atomic_block)

    with transaction.atomic():  # as seed_test_data calls it
        call_command("load_seed_scenes", *paths, "--delay", "7")
    scenes = [Scene.objects.get(key=read_seed_scene(path).key) for path in paths]
    assert maybe_render.call_args_list == [
        mock.call(scene.key, scene.screenshot_version) for scene in scenes
    ]
    assert sleep.call_args_list == [mock.call(7.0)]
    assert in_transaction == [False]


@pytest.mark.django_db(transaction=True)
def test_reload_requests_only_missing_screenshots(
    rendering_on, sleep, maybe_render, capsys
):
    paths = seed_scene_paths()[:2]
    first, second = [read_seed_scene(path).key for path in paths]
    render = maybe_render.side_effect
    maybe_render.side_effect = lambda key, version: (
        RenderOutcome.OVER_CAP if key == second else render(key, version)
    )
    call_command("load_seed_scenes", *paths)  # a refused render doesn't raise
    assert f"{second} (over cap)" in capsys.readouterr().out

    maybe_render.reset_mock()
    maybe_render.side_effect = render
    call_command("load_seed_scenes", *paths)
    out = capsys.readouterr().out
    assert f"unchanged {second}" in out
    assert f"{first}: current" in out
    assert [call.args[0] for call in maybe_render.call_args_list] == [second]


@pytest.mark.django_db(transaction=True)
def test_command_requests_nothing_when_rendering_is_off(qa_path, qa_seed, capsys):
    call_command("load_seed_scenes", qa_path)
    assert capsys.readouterr().out == f"created {qa_seed.key}\n"
