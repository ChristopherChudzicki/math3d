from typing import Any

import dj_database_url
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import connections
from tqdm import tqdm

from scenes.models import (
    LegacyScene,
    Scene,
    given_timestamps,
    is_invalid_key_error,
)

# The author stays behind: a pulled copy carries no personal data.
COPIED_FIELDS = (
    "items",
    "item_order",
    "title",
    "archived",
    "times_accessed",
    "last_accessed",
    "is_legacy",
    "created_date",
    "modified_date",
    "content_modified_date",
    "indexable",
)


def upsert_scene(source: Scene) -> bool:
    """
    Upsert a copy of ``source``, dates included; return False (and skip) if
    the key is invalid.

    Non-key validation failures (e.g. invalid items) re-raise so the pull fails
    loudly rather than silently skipping corrupt data as if its key were invalid.
    """
    try:
        with given_timestamps():
            Scene.objects.update_or_create(
                key=source.key,
                defaults={field: getattr(source, field) for field in COPIED_FIELDS},
            )
    except ValidationError as e:
        if is_invalid_key_error(e):
            return False
        raise
    return True


class Command(BaseCommand):
    help = "Pull Scene and LegacyScene data from an external database."

    def add_arguments(self, parser):
        parser.add_argument(
            "--database-url",
            type=str,
            default=getattr(settings, "INGESTION_DATABASE_URL", None),
            help="Database URL for the source database",
        )
        parser.add_argument(
            "--chunk-size",
            type=int,
            default=500,
            help="Number of records to process in each chunk (default: 500)",
        )

    def fetch_scenes(self, source_db, chunk_size):
        """
        Fetch and process scenes from the external database.

        Returns the invalid keys that were skipped. Reporting is deferred to
        ``handle()`` so the legacy-scene pull still runs — an invalid key in the
        source must not abort the rest of the ingest.
        """

        # Create temporary model that uses the external database
        class ExternalScene(Scene):
            class Meta:
                proxy = True
                app_label = "scenes"
                db_table = "scenes_scene"
                managed = False

        # Fetch and process scenes
        external_scenes = ExternalScene.objects.using(source_db)

        total_scenes = external_scenes.count()
        self.stdout.write(f"Total scenes to fetch: {total_scenes}")

        # Use iterator() to avoid loading all records into memory at once
        scene_iterator = external_scenes.iterator(chunk_size=chunk_size)

        invalid_keys = []
        for external_scene in tqdm(
            scene_iterator, total=total_scenes, desc="Fetching scenes"
        ):
            if not upsert_scene(external_scene):
                invalid_keys.append(external_scene.key)
        return invalid_keys

    def fetch_legacy_scenes(self, source_db, chunk_size):
        """Fetch and process legacy scenes from the external database."""

        # Create temporary model that uses the external database
        class ExternalLegacyScene(LegacyScene):
            class Meta:
                proxy = True
                app_label = "scenes"
                db_table = "scenes_legacyscene"
                managed = False

        # Fetch and process legacy scenes
        external_legacy_scenes = ExternalLegacyScene.objects.using(source_db)

        total_legacy_scenes = external_legacy_scenes.count()
        self.stdout.write(f"Total legacy scenes to fetch: {total_legacy_scenes}")

        legacy_scene_iterator = external_legacy_scenes.iterator(chunk_size=chunk_size)

        for external_legacy_scene in tqdm(
            legacy_scene_iterator,
            total=total_legacy_scenes,
            desc="Fetching legacy scenes",
        ):
            legacy_scene_dict = {
                "key": external_legacy_scene.key,
                "times_accessed": external_legacy_scene.times_accessed,
                "last_accessed": external_legacy_scene.last_accessed,
                "dehydrated": external_legacy_scene.dehydrated,
                "migration_note": external_legacy_scene.migration_note,
            }
            LegacyScene.objects.update_or_create(
                key=legacy_scene_dict["key"], defaults=legacy_scene_dict
            )

    def handle(self, *args, **kwargs):
        database_url = kwargs.get("database_url")
        chunk_size = kwargs["chunk_size"]

        if not database_url:
            raise ValueError(
                "Database URL must be provided either via --database-url argument or INGESTION_DATABASE_URL setting"
            )

        # Parse the database URL using dj_database_url
        db_config: dict[str, Any] = dict(dj_database_url.parse(database_url))

        # Ensure the config has all required Django database settings
        db_config.setdefault("OPTIONS", {})
        db_config.setdefault("CONN_MAX_AGE", 0)
        db_config.setdefault("CONN_HEALTH_CHECKS", False)
        db_config.setdefault("TIME_ZONE", None)
        db_config.setdefault("ATOMIC_REQUESTS", False)
        db_config.setdefault("AUTOCOMMIT", True)

        # Add the temporary database configuration
        temp_db_alias = "temp_ingestion"
        connections.databases[temp_db_alias] = db_config
        source_db = temp_db_alias

        # Fetch scenes and legacy scenes. Invalid keys are skipped (not fatal
        # mid-run) so both pulls complete; report them at the very end.
        invalid_keys = self.fetch_scenes(source_db, chunk_size)
        self.fetch_legacy_scenes(source_db, chunk_size)

        self.stdout.write(self.style.SUCCESS("Successfully fetched all scenes."))

        if invalid_keys:
            raise CommandError(
                f"Pull completed, but skipped {len(invalid_keys)} scene(s) with "
                f"invalid keys: {invalid_keys!r}"
            )
