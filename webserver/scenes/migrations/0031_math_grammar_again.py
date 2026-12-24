from importlib import import_module

from django.db import migrations

# 0030's three rewrites, for scenes saved after it by an editor that didn't yet
# keep to the grammar for stored math (ADR 0014). The parser shows their `2*x`
# as an error.
forwards = import_module("scenes.migrations.0030_math_grammar").forwards


class Migration(migrations.Migration):
    dependencies = [("scenes", "0030_math_grammar")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
