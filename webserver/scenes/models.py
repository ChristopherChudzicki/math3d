import datetime
import random
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.functions import Now
from django.utils import timezone

from authentication.models import CustomUser
from scenes.validators import validate_math_items

# The authority for scene keys, backing both the field validator and the DB
# CHECK. The screenshots and app Workers check paths against the same charset.
# `app` in any case collides with the /app/ route prefix: React Router matches
# paths case-insensitively. `\Z`, not `$`: Python's `$` also matches before a
# trailing newline. Postgres supports both the lookahead and `\Z`.
SCENE_KEY_PATTERN = r"^(?![Aa][Pp][Pp]$)[A-Za-z0-9_-]{2,80}\Z"
SCENE_KEY_VALIDATOR = RegexValidator(
    regex=SCENE_KEY_PATTERN,
    message=(
        "Scene key must be 2–80 letters, digits, hyphens or underscores, "
        "and not a reserved word."
    ),
)


def is_invalid_key_error(error: ValidationError) -> bool:
    """
    True iff a ValidationError from ``Scene.save()`` was caused by the key.

    ``full_clean()`` runs every field validator (including ``validate_math_items``
    on ``items``), so a ValidationError can mean an invalid key *or* invalid
    items. ``error_dict`` is keyed by field name; only treat the key as the
    cause when "key" is present. Errors raised without a dict (no ``error_dict``)
    are not key errors.
    """
    return "key" in getattr(error, "error_dict", {})


KEY_ALPHABET = "123456789" + "abcdefghijklmnopqrstuvwxyz" + "ABCDEFGHIJKLMNPQRSTUVWXYZ"


def _random_key(length):
    return "".join(random.choices(KEY_ALPHABET, k=length))


def random_key(length=10, depth=0):
    key = _random_key(length)
    if (
        Scene.objects.filter(key=key).exists()
        or LegacyScene.objects.filter(key=key).exists()
    ):
        return random_key(length, depth + 1)
    return key


class LegacyScene(models.Model):
    """
    A scene that was created in the legacy system.
    """

    key = models.CharField(max_length=80, unique=True, default=random_key)
    times_accessed = models.IntegerField(default=0)
    last_accessed = models.DateTimeField(default=timezone.now)
    dehydrated = models.JSONField()
    migration_note = models.TextField(default="")


_given_timestamps: ContextVar[bool] = ContextVar("given_timestamps", default=False)


@contextmanager
def given_timestamps() -> Iterator[None]:
    """
    Inside this block, TimestampedModel.save() stamps nothing: it writes
    created_date and modified_date as set on the instance, so set both. For
    copying rows whose dates are real (imports, translations); keep it to that
    write.
    """
    token = _given_timestamps.set(True)
    try:
        yield
    finally:
        _given_timestamps.reset(token)


class TimestampedModel(models.Model):
    """
    A base model with created_date and modified_date fields.

    Similar behavior can be achieved with DateTimeField using auto_now_add and
    auto_now. However, using auto_now and auto_now_add, on an initial save, the
    created_date and modified_date fields are generated with different timestamp
    function calls, resulting in slightly different times:
    >>> model.save()
    >>> s.modified_date - s.created_date
    datetime.timedelta(microseconds=14)
    """

    created_date = models.DateTimeField(default=timezone.now)
    modified_date = models.DateTimeField(default=timezone.now)

    class Meta:
        abstract = True

    def save(self, **kwargs):
        if _given_timestamps.get():
            return super().save(**kwargs)
        update_fields = kwargs.get("update_fields")
        if update_fields is not None and not update_fields:
            # Django's documented no-op: no write, no signals. Bump the
            # timestamps anyway and the instance would disagree with its row.
            return super().save(**kwargs)
        now = timezone.now()
        if not self.pk:
            self.created_date = now
        self.modified_date = now
        if update_fields:
            # Django writes only the listed columns, so carry the bump along.
            kwargs["update_fields"] = {*update_fields, "modified_date"}
        return super().save(**kwargs)


class SceneQuerySet(models.QuerySet):
    def indexable(self) -> SceneQuerySet:
        """The scenes search engines may index: listed in the scene sitemap,
        and no noindex on their pages. Read the rule here, not from the field,
        so both stay in step as it grows."""
        return self.filter(indexable=True)


class Scene(TimestampedModel):
    """
    A Scene.
    """

    objects = SceneQuerySet.as_manager()

    key = models.CharField(
        max_length=80,
        unique=True,
        default=random_key,
        validators=[SCENE_KEY_VALIDATOR],
    )
    items = models.JSONField(validators=[validate_math_items])
    item_order = models.JSONField()

    # Blank means untitled.
    title = models.TextField(blank=True, default="")
    # SET_NULL, not CASCADE: a published scene's link is shared and must survive
    # its author deleting their account.
    author = models.ForeignKey(
        CustomUser, blank=True, null=True, on_delete=models.SET_NULL
    )

    archived = models.BooleanField(default=False)

    times_accessed = models.IntegerField(default=0)
    # When the scene was last opened (record_access). Until then, when its row was
    # created or this column was added, whichever is later. While is_legacy,
    # LegacyScene.last_accessed goes back further. db_default serves old dynos'
    # inserts during release.
    last_accessed = models.DateTimeField(default=timezone.now, db_default=Now())

    # True while the row is a provisional translation of a LegacyScene (banner
    # shown, re-translated on read); False once something owns the content.
    is_legacy = models.BooleanField(default=False)

    # Bumped only by the edits that request a screenshot render (create, items,
    # item_order). db_default serves old dynos' inserts during release.
    content_modified_date = models.DateTimeField(default=timezone.now, db_default=Now())

    # Read through SceneQuerySet.indexable(). db_default serves old dynos'
    # inserts during release.
    indexable = models.BooleanField(default=False, db_default=False)

    @property
    def screenshot_version(self) -> str:
        """The render's version tag and the image URL's ``v``. Canonical UTC, so
        one instant always gives one string."""
        return self.content_modified_date.astimezone(datetime.UTC).isoformat(
            timespec="microseconds"
        )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(key__regex=SCENE_KEY_PATTERN),
                name="scene_key_valid",
            ),
            models.CheckConstraint(
                condition=~models.Q(title__regex=r"[\r\n]"),
                name="scene_title_single_line",
            ),
        ]
        indexes = [
            GinIndex(
                name="title_gin_trgm_index",
                fields=["title"],
                opclasses=["gin_trgm_ops"],
            ),
            # The scene sitemap's query; few scenes are indexable.
            models.Index(
                fields=["id"],
                condition=models.Q(indexable=True),
                name="scene_indexable_index",
            ),
        ]
        ordering = ["id"]

    def __str__(self):
        return self.key

    def save(self, **kwargs):
        # full_clean() validates every field, so update_fields narrows the write
        # but not the validation: an invalid `items` blocks a title-only save.
        self.full_clean()
        return super().save(**kwargs)


class ExampleScene(models.Model):
    """A scene in the Examples list, which is ordered by ``position``."""

    scene = models.OneToOneField(
        Scene, on_delete=models.CASCADE, related_name="example"
    )
    position = models.PositiveSmallIntegerField(unique=True)

    class Meta:
        ordering = ["position"]

    def __str__(self):
        return f"{self.position}: {self.scene.key}"


class RenderDay(models.Model):
    """One row per UTC day; ``count`` is that day's reservation total (the
    historical usage record — never reset). Bumped by the raw upsert in
    ``scenes.screenshots.reserve_render_slot``; ``modified`` is set by that SQL
    (``auto_now`` would not fire — no ``.save()`` is called)."""

    day = models.DateField(primary_key=True)
    count = models.PositiveIntegerField(default=0)
    modified = models.DateTimeField(default=timezone.now)


class RenderMonth(models.Model):
    """One row per UTC month (first-of-month). See ``RenderDay``; kept
    indefinitely (~12 tiny rows/year = the usage history a singleton would
    overwrite)."""

    month = models.DateField(primary_key=True)
    count = models.PositiveIntegerField(default=0)
    modified = models.DateTimeField(default=timezone.now)
