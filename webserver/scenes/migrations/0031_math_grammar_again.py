from importlib import import_module

from django.db import migrations

fence_brackets = import_module("scenes.migrations.0029_fence_brackets").forwards
rewrite_math = import_module("scenes.migrations.0030_math_grammar").forwards


def forwards(apps, schema_editor):
    """0030's and 0029's rewrites, for scenes saved after them by an editor that
    didn't yet keep to the grammar for stored math (ADR 0014). The parser shows
    their `2*x` or pasted `[1,2,3]` as an error."""
    # 0030's first: it locks every row until the migration commits. 0029's reads
    # without a lock, so alone it could overwrite a save by the release still
    # serving.
    rewrite_math(apps, schema_editor)
    fence_brackets(apps, schema_editor)


class Migration(migrations.Migration):
    dependencies = [("scenes", "0030_math_grammar")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
