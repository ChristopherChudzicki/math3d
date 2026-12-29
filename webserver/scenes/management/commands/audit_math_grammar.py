"""Lists the math fields of stored scenes that are outside the grammar for
stored math (ADR 0014). The API gives a server error rather than return such a
scene, and ``pull_scenes`` stops at one. If it is a legacy scene's stored
translation, ``migrate_legacy_data --filter <key>`` replaces or deletes it.
Read-only. A line for each field, tab-separated, then totals:

    key  item id  field  reason  offset  the text around the offset

    uv run ./manage.py audit_math_grammar

The lines are users' scenes: keep them out of the repository.
"""

import json
from collections import Counter
from functools import lru_cache

from django.core.management.base import BaseCommand

from scenes.math_grammar import check_grammar, math_texts
from scenes.models import Scene

# Most texts recur across scenes, such as an item's defaults.
_check = lru_cache(maxsize=100_000)(check_grammar)


class Command(BaseCommand):
    help = "List the saved math fields outside the grammar (read-only)."

    def handle(self, *args, **options):
        checked: Counter[str] = Counter()
        reasons: Counter[str] = Counter()
        outside = set()
        scenes = Scene.objects.order_by("key").values_list("key", "items")
        for key, items in scenes.iterator(chunk_size=500):
            checked["scenes"] += 1
            for item in items:
                for field, text in math_texts(item["properties"]):
                    checked["fields"] += 1
                    if refusal := _check(text):
                        reasons[refusal.reason] += 1
                        outside.add(key)
                        at = refusal.offset
                        around = json.dumps(text[max(at - 20, 0) : at + 20])
                        line = [key, item["id"], field, refusal.reason, at, around]
                        self.stdout.write("\t".join(map(str, line)))

        self.stdout.write(
            f"Checked {checked['fields']} math fields in {checked['scenes']} scenes. "
            f"Outside the grammar: {reasons.total()} fields {dict(reasons)} "
            f"in {len(outside)} scenes."
        )
