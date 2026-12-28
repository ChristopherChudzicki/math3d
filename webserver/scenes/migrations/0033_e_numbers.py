from django.db import migrations

from scenes.migrations._0033_e_numbers import rewrite_item

BATCH = 500


def forwards(apps, schema_editor):
    # Legacy rows are re-translated, so rewritten, on each GET (api.get_scene).
    Scene = apps.get_model("scenes", "Scene")
    changed = []
    # Locked, so a save by the release still serving waits for the migration
    # and `bulk_update` can't overwrite it.
    scenes = (
        Scene.objects.filter(is_legacy=False).select_for_update().only("id", "items")
    )
    for scene in scenes.iterator(chunk_size=BATCH):
        items = [rewrite_item(item) for item in scene.items]
        if items != scene.items:
            scene.items = items
            changed.append(scene)
        if len(changed) == BATCH:
            Scene.objects.bulk_update(changed, ["items"])
            changed = []
    Scene.objects.bulk_update(changed, ["items"])


class Migration(migrations.Migration):
    dependencies = [("scenes", "0032_last_accessed")]
    # Both forms have the same value, and a camera the same view, so there's
    # nothing to undo.
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
