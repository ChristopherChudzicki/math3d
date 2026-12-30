from django.db import migrations

# In SQL, since opening a scene updates its row, and so waits for a migration
# that has written it: row by row in Python takes minutes for 150,000 scenes.
#
# Translated legacy scenes too: api.get_scene serves the stored copy when
# translating again fails, and the schema refuses an unknown property.
FORWARDS = """
UPDATE scenes_scene SET items = (
    SELECT jsonb_agg(item #- '{properties,zOrder}' ORDER BY i)
    FROM jsonb_array_elements(items) WITH ORDINALITY AS t(item, i)
)
WHERE items @? '$[*].properties.zOrder'
"""

# The schema before this requires zOrder on every item that has a zIndex. The
# values are gone; an empty one means the automatic order.
BACKWARDS = """
UPDATE scenes_scene SET items = (
    SELECT jsonb_agg(
        CASE WHEN item @? '$.properties.zIndex'
        THEN jsonb_set(item, '{properties,zOrder}', '""')
        ELSE item END
        ORDER BY i
    )
    FROM jsonb_array_elements(items) WITH ORDINALITY AS t(item, i)
)
WHERE items @? '$[*].properties.zIndex'
"""


class Migration(migrations.Migration):
    dependencies = [("scenes", "0033_e_numbers")]
    operations = [migrations.RunSQL(FORWARDS, BACKWARDS)]
