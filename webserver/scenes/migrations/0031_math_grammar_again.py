import re

from django.db import migrations

from scenes.migrations._0029_brackets import NOT_MATH, fence_properties
from scenes.migrations._0030_math_grammar import rewrite_properties

BATCH = 500

# A pasted `2 * 3` and `x ^ 2` were stored with their spaces, and 0030's rewrite
# leaves these: `2\cdot 3`, `x ^ 2`. The grammar has neither. A longer exponent
# keeps its space, and so its error: `x^10` would be x^1 followed by a 0.
_SPACES = re.compile(r"(?<=\\cdot) +(?=[0-9.])|(?<!\\) +(?=\^)|(?<=\^) +(?![\w.]{2})")


def _drop_spaces(value):
    if isinstance(value, str):
        return _SPACES.sub("", value)
    if isinstance(value, list):
        return [_drop_spaces(item) for item in value]
    if isinstance(value, dict):
        return {key: _drop_spaces(item) for key, item in value.items()}
    return value


def _migrate(item):
    properties = fence_properties(rewrite_properties(item["properties"]))
    return {
        **item,
        "properties": {
            key: value if key in NOT_MATH else _drop_spaces(value)
            for key, value in properties.items()
        },
    }


def forwards(apps, schema_editor):
    """0030's and 0029's rewrites, for scenes saved after them by an editor that
    didn't yet keep to the grammar for stored math (ADR 0014). The parser shows
    their `2*x` or pasted `[1,2,3]` as an error."""
    # Legacy rows are re-translated, so rewritten, on each GET (api.get_scene).
    Scene = apps.get_model("scenes", "Scene")
    changed = []
    # Locked, so a save by the release still serving waits for the migration
    # and `bulk_update` can't overwrite it.
    scenes = (
        Scene.objects.filter(is_legacy=False).select_for_update().only("id", "items")
    )
    for scene in scenes.iterator(chunk_size=BATCH):
        items = [_migrate(item) for item in scene.items]
        if items != scene.items:
            scene.items = items
            changed.append(scene)
        if len(changed) == BATCH:
            Scene.objects.bulk_update(changed, ["items"])
            changed = []
    Scene.objects.bulk_update(changed, ["items"])


class Migration(migrations.Migration):
    dependencies = [("scenes", "0030_math_grammar")]
    # Both forms mean the same, so there's nothing to undo.
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
