from types import SimpleNamespace

import pytest
from django.core.management import call_command

from scenes.factories import SceneFactory
from scenes.management.commands import audit_math_grammar
from scenes.models import LegacyScene, Scene

pytestmark = pytest.mark.django_db


def _stored(coords: str | list[str], *, is_legacy=False) -> Scene:
    scene = SceneFactory.create()
    items = [{"id": "p", "type": "POINT", "properties": {"coords": coords}}]
    # Bypasses the items validator, which wants every point property.
    Scene.objects.filter(pk=scene.pk).update(items=items, is_legacy=is_legacy)
    return scene


@pytest.fixture
def audit(capsys):
    def run(*args) -> list[str]:
        call_command("audit_math_grammar", *args)
        return capsys.readouterr().out.splitlines()

    return run


def test_it_lists_each_field_outside_the_grammar_and_the_totals(audit):
    _stored("1+")
    # Two texts, so that scenes and fields are not the same number.
    scene = _stored(["a b", "a" * 30 + " b"])
    _stored("[1,2]", is_legacy=True)

    *lines, total, not_checked = audit()

    assert lines == [
        f'{scene.key}\tp\tcoords.0\tgrammar\t1\t"a b"',
        # The text shown stops 20 characters before the offset.
        f'{scene.key}\tp\tcoords.1\tgrammar\t30\t"{"a" * 20} b"',
    ]
    assert total == (
        "Checked 3 math fields in 2 scenes. "
        "Outside the grammar: 2 fields {'grammar': 2} in 1 scenes."
    )
    assert not_checked.startswith("Not checked: 1 stored translations")


def test_legacy_checks_the_translation_of_each_scene_no_saved_one_replaces(
    audit, monkeypatch
):
    replaced = _stored("1")
    # Opened before, so a translation of it is stored.
    opened = _stored("1", is_legacy=True)
    for key in [replaced.key, opened.key, "fails"]:
        LegacyScene.objects.create(key=key, dehydrated={"key": key})

    def translate(dehydrated):
        if dehydrated["key"] == "fails":
            raise ValueError
        items = [{"id": "p", "type": "POINT", "properties": {"coords": "x y"}}]
        return SimpleNamespace(items=items)

    monkeypatch.setattr(audit_math_grammar, "translate_legacy_scene", translate)

    *lines, _, not_checked = audit("--legacy")

    assert [line.split("\t")[0] for line in lines] == [opened.key]
    assert not_checked == (
        "Not checked: 1 legacy scenes the translator fails on: fails"
    )
