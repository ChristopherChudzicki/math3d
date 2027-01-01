import copy
import logging
import math
import re
import signal
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

import pydantic
from django.core.exceptions import ValidationError
from django.db import transaction

from scenes.legacy_scene_utils import (
    accented_names,
    constants,
    e_numbers,
    golden_ratio,
    math_grammar,
)
from scenes.legacy_scene_utils.default_data import set_defaults
from scenes.legacy_scene_utils.issue_log import Issue, IssueLog
from scenes.legacy_scene_utils.non_ascii import convert_items
from scenes.legacy_scene_utils.reserved_names import Renames, rename_scene
from scenes.legacy_scene_utils.translate import (
    INITIAL_ITEMS,
    ItemMigrator,
    blank_to_empty,
)
from scenes.models import LegacyScene, Scene, given_timestamps, is_invalid_key_error
from scenes.schemas.colors import COLOR_ERROR
from scenes.schemas.math_items import MATH_GRAMMAR, NON_ASCII_MATH, validate_items

logger = logging.getLogger(__name__)


def parse_value(value: str, default: float) -> float:
    """
    Parse a legacy axis scale: a number, "a/b", or "\\frac{a}{b}" (either may
    be negated; LaTeX spaces allowed). Anything else, e.g. a variable, falls
    back to the default.
    """
    value = value.replace("\\ ", "").strip()
    sign = 1.0
    if value.startswith("-\\frac"):
        sign, value = -1.0, value[1:]
    frac = re.fullmatch(r"\\frac\{([^{}]+)\}\{([^{}]+)\}", value)
    if frac:
        value = f"{frac[1]}/{frac[2]}"
    try:
        if "/" in value:
            numerator, denominator = value.split("/")
            result = float(numerator) / float(denominator)
        else:
            result = float(value)
    except ValueError, ZeroDivisionError:
        return default
    return sign * result if math.isfinite(result) else default


AxisScale = float | str

# A zero axis scale flattens the scene in math3d-react, but math3d-next's camera
# coordinates are divided by the scale (viewport/Camera.tsx), so 0 can't be
# stored. This is flat to the eye, and a power of two divides the camera exactly.
FLAT_AXIS_SCALE = "1/1024"

_AXES = (("axis-x", "1"), ("axis-y", "1"), ("axis-z", "1/2"))


def flatten_zero_axis_scales(old_items: dict) -> None:
    """Replace each axis scale that is 0 with ``FLAT_AXIS_SCALE``."""
    for axis_id, default_text in _AXES:
        raw = str(old_items[axis_id].get("scale", default_text))
        if parse_value(raw, math.nan) == 0:
            old_items[axis_id] = {**old_items[axis_id], "scale": FLAT_AXIS_SCALE}


def get_axis_scales(old_items: dict) -> tuple[AxisScale, AxisScale, AxisScale]:
    """Get the axis scales from the legacy axis items (flat dicts). A scale
    that isn't a plain number stays an expression for math3d-next to evaluate,
    as it does the axis's own. A negative scale mirrors its axis in both apps
    and is kept. A blank one is 1.0, math3d-next's fallback for a scale it
    can't evaluate (useAxesInfo.tsx)."""
    scales: list[AxisScale] = []
    for axis_id, default_text in _AXES:
        raw = str(old_items[axis_id].get("scale", default_text))
        value = parse_value(raw, math.nan)
        if not math.isnan(value):
            scales.append(value)
        elif not blank_to_empty(raw):
            scales.append(1.0)
        else:
            scales.append(raw)
    return scales[0], scales[1], scales[2]


def legacy_title(metadata: dict) -> str:
    """Legacy titles may span lines and store "Untitled"; Scene titles are
    single-line, and blank means untitled."""
    title = re.sub(r"\r\n|[\r\n]", " ", metadata.get("title", "")).strip()
    return "" if title == "Untitled" else title


@dataclass
class TranslatedScene:
    items: list[dict]
    item_order: dict[str, list[str]]
    title: str
    creation_date: str | None
    issues: list[Issue]
    renames: Renames


def translate_legacy_scene(dehydrated: dict) -> TranslatedScene:
    """Translate a legacy scene's dehydrated blob without touching the database."""
    dehydrated = copy.deepcopy(dehydrated)
    set_defaults(dehydrated)

    for item_id, item in dehydrated["folders"].items():
        item["type"] = "FOLDER"

    symbols = dehydrated["mathSymbols"]
    for item_id, item in symbols.items():
        if item["type"] == "VARIABLE_SLIDER" and "value" not in item:
            item["value"] = dehydrated["sliderValues"][item_id]

    old_items = {
        **INITIAL_ITEMS,
        **dehydrated["folders"],
        **dehydrated["mathGraphics"],
        **dehydrated["mathSymbols"],
    }
    for item_id, defaults in INITIAL_ITEMS.items():
        old_items[item_id] = {**defaults, **old_items[item_id]}
    # Before the axis scales are read, so `−2` is read as a number.
    old_items = convert_items(old_items)

    translated = _translate_converted(old_items, dehydrated)
    validate_items(translated.items)
    return translated


def _translate_converted(
    old_items: dict[str, dict], dehydrated: dict
) -> TranslatedScene:
    marked = accented_names.mark(old_items)
    if marked is not None:
        # If the marked scene fails, the original's error names its `ê`.
        try:
            return _translate_items(marked, dehydrated, decorate=True)
        except pydantic.ValidationError, accented_names.Undecorated:
            pass
    return _translate_items(old_items, dehydrated, decorate=False)


def _translate_items(
    old_items: dict[str, dict], dehydrated: dict, *, decorate: bool
) -> TranslatedScene:
    log = IssueLog()
    flatten_zero_axis_scales(old_items)
    axis_scales = get_axis_scales(old_items)

    migrator = ItemMigrator(
        log=log,
        x_scale=axis_scales[0],
        y_scale=axis_scales[1],
        z_scale=axis_scales[2],
    )
    items = []
    for item_id, item in old_items.items():
        items.append(migrator.translate_item(item, item_id).model_dump(mode="json"))

    item_order = copy.deepcopy(dehydrated["sortableTree"])
    item_order["main"] = item_order["root"]
    del item_order["root"]

    # In math3d-react, if a folder has 100% default settings, the item won't
    # even exist in the dehydrated folder data, only in item_order.
    for folder_id in item_order["main"]:
        if folder_id not in {item["id"] for item in items}:
            items.append(
                migrator.translate_item(
                    {
                        "type": "FOLDER",
                    },
                    folder_id,
                ).model_dump(mode="json")
            )

    # math3d-react can have orphaned folders in the item_order that don't
    # exist in the main tree. This seems to happen if you add then delete a
    # folder. Let's remove them.
    for folder_id in list(item_order):
        if not item_order[folder_id] and folder_id not in item_order["main"]:
            del item_order[folder_id]

    if decorate:
        items = accented_names.decorate(items, migrator.log)
    items, renamed = rename_scene(items, migrator.log)
    items = constants.rewrite_scene(items)
    # The last rewrites, so they read the text those above write.
    items = math_grammar.rewrite_scene(items)
    items = e_numbers.rewrite_scene(items)
    items, item_order = golden_ratio.define(items, item_order)

    metadata = dehydrated["metadata"]
    creation_date = metadata.get("creationDate")
    return TranslatedScene(
        items=items,
        item_order=item_order,
        title=legacy_title(metadata),
        creation_date=None if creation_date is None else creation_date.replace('"', ""),
        issues=migrator.log.issues(),
        renames=renamed,
    )


class UntranslatableScene(Exception):
    """A legacy scene whose translation has math or a color the API refuses."""


def _reason(error) -> str:
    """One of pydantic's errors about a text it refused, for the migration note."""
    if error["type"] != MATH_GRAMMAR:
        return error["msg"]
    # (0, "POINT", "properties", "coords")
    _, item_type, _, *field = error["loc"]
    where = ".".join(map(str, field))
    return f"{error['msg']} in {item_type} {where}: {error['ctx']['excerpt']}"


class TranslationTimeout(Exception):
    """Translating a legacy scene ran past its time limit."""


def _raise_timeout(signum, frame):
    raise TranslationTimeout


@contextmanager
def time_limit(seconds: float | None) -> Iterator[None]:
    """
    Raise ``TranslationTimeout`` in the body after ``seconds`` of wall-clock
    time, via SIGALRM. Uncapped when ``seconds`` is None, and, logging an
    error (a Sentry event), off the main thread (only it can set signal
    handlers; runserver serves on other threads) or when another ITIMER_REAL
    timer is armed.
    """
    if seconds is None:
        yield
        return
    if (
        threading.current_thread() is not threading.main_thread()
        or signal.getitimer(signal.ITIMER_REAL)[0]
    ):
        logger.error("Translating with no time limit: SIGALRM is unavailable")
        yield
        return
    previous = signal.signal(signal.SIGALRM, _raise_timeout)
    try:
        signal.setitimer(signal.ITIMER_REAL, seconds)
        yield
    finally:
        # Nested, so the handler is restored even if the alarm fires here.
        try:
            signal.setitimer(signal.ITIMER_REAL, 0)
        finally:
            signal.signal(signal.SIGALRM, previous)


def migrate_scene(
    legacy_scene: LegacyScene, time_limit_seconds: float | None = None
) -> TranslatedScene | None:
    """
    Translate a legacy scene and store the result as its legacy ``Scene``.
    ``time_limit_seconds`` caps the translation only, never the writes: past
    it, ``TranslationTimeout`` is raised and nothing is written.
    """
    try:
        with time_limit(time_limit_seconds):
            translated = translate_legacy_scene(legacy_scene.dehydrated)
    except pydantic.ValidationError as e:
        refusals = (NON_ASCII_MATH, MATH_GRAMMAR, COLOR_ERROR)
        if any(x["type"] not in refusals for x in e.errors()):
            raise
        # Non-ASCII math stops the translator at the first item that has any.
        # Before the atomic block, so raising keeps both writes.
        messages = dict.fromkeys(map(_reason, e.errors()))
        legacy_scene.migration_note = f"ERROR {'; '.join(messages)}"
        legacy_scene.save(update_fields=["migration_note"])
        Scene.objects.filter(key=legacy_scene.key, is_legacy=True).delete()
        raise UntranslatableScene(legacy_scene.key) from e
    if translated.creation_date is None:
        raise KeyError("creationDate")
    with transaction.atomic():
        try:
            with given_timestamps():
                Scene.objects.update_or_create(
                    key=legacy_scene.key,
                    defaults={
                        "items": translated.items,
                        "item_order": translated.item_order,
                        "title": translated.title,
                        "times_accessed": legacy_scene.times_accessed,
                        "is_legacy": True,
                        "created_date": translated.creation_date,
                        "modified_date": translated.creation_date,
                        "content_modified_date": translated.creation_date,
                    },
                )
        except ValidationError as e:
            if not is_invalid_key_error(e):
                # Only an invalid key is skipped; anything else (items, a bad
                # creationDate) fails loudly.
                raise
            logger.warning(
                "Skipping migration of legacy scene with invalid key %r",
                legacy_scene.key,
            )
            return None

        legacy_scene.migration_note = "\n".join(
            f"{issue.severity.name} {issue.message}" for issue in translated.issues
        )
        legacy_scene.save(update_fields=["migration_note"])
    return translated
