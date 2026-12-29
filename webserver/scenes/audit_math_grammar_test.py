import pytest
from django.core.management import call_command

from scenes.factories import SceneFactory
from scenes.models import Scene

pytestmark = pytest.mark.django_db


def _stored(coords: str | list[str], *, is_legacy=False) -> Scene:
    scene = SceneFactory.create()
    items = [{"id": "p", "type": "POINT", "properties": {"coords": coords}}]
    # Bypasses the items validator, which wants every point property.
    Scene.objects.filter(pk=scene.pk).update(items=items, is_legacy=is_legacy)
    return scene


@pytest.fixture
def audit(capsys):
    def run() -> list[str]:
        call_command("audit_math_grammar")
        return capsys.readouterr().out.splitlines()

    return run


def test_it_lists_each_field_outside_the_grammar_and_the_totals(audit):
    _stored("1+")
    # Two texts, so that scenes and fields are not the same number.
    scene = _stored(["a b", "a" * 30 + " b"])

    *lines, total = audit()

    assert lines == [
        f'{scene.key}\tp\tcoords.0\tgrammar\t1\t"a b"',
        # The text shown stops 20 characters before the offset.
        f'{scene.key}\tp\tcoords.1\tgrammar\t30\t"{"a" * 20} b"',
    ]
    assert total == (
        "Checked 3 math fields in 2 scenes. "
        "Outside the grammar: 2 fields {'grammar': 2} in 1 scenes."
    )


def test_it_checks_the_stored_translation_of_a_legacy_scene(audit):
    scene = _stored("[1,2]", is_legacy=True)
    assert audit()[0].startswith(f"{scene.key}\tp\tcoords")
