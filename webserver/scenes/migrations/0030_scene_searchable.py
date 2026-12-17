from django.db import migrations, models


def mark_examples(apps, schema_editor):
    Scene = apps.get_model("scenes", "Scene")
    Scene.objects.filter(example__isnull=False).update(searchable=True)


class Migration(migrations.Migration):
    dependencies = [("scenes", "0029_fence_brackets")]

    operations = [
        migrations.AddField(
            model_name="scene",
            name="searchable",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddIndex(
            model_name="scene",
            index=models.Index(
                condition=models.Q(searchable=True),
                fields=["id"],
                name="scene_searchable_index",
            ),
        ),
        migrations.RunPython(mark_examples, migrations.RunPython.noop),
    ]
