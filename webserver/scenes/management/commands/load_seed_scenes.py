from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from scenes.management.commands.render_scenes import DEFAULT_DELAY_SECONDS
from scenes.screenshots import rendering_enabled
from scenes.seed_scenes import (
    SeedSceneError,
    load_seed_scenes,
    read_seed_scene,
    seed_scene_paths,
)


class Command(BaseCommand):
    help = (
        "Load committed seed scenes (scenes/seed_scenes/) into the database, "
        "upserting by key. Idempotent; never deletes a scene."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "files",
            nargs="*",
            type=Path,
            help="Seed files to load (default: every file in seed_scenes/qa/ "
            "and seed_scenes/examples/).",
        )
        parser.add_argument(
            "--delay",
            type=float,
            default=DEFAULT_DELAY_SECONDS,
            help="Seconds to wait between render requests, as in render_scenes.",
        )

    def handle(self, *args, files: list[Path], delay: float, **options):
        paths = files or seed_scene_paths()
        # Parse every file first so a bad one is reported by name.
        try:
            seeds = [read_seed_scene(path) for path in paths]
        except SeedSceneError as error:
            raise CommandError(str(error)) from error
        try:
            loaded = load_seed_scenes(seeds)
        except ValidationError as error:
            raise CommandError("; ".join(error.messages)) from error
        for scene, status, _ in loaded:
            self.stdout.write(f"{status} {scene.key}")
        keys = [scene.key for scene, _, needs_render in loaded if needs_render]
        if keys and rendering_enabled():
            # seed_test_data calls this inside its own transaction: rendering
            # before that commits would hold it open through every delay.
            transaction.on_commit(lambda: self.request_renders(keys, delay))

    def request_renders(self, keys: list[str], delay: float) -> None:
        # Printed first, so an interrupted run still says how to finish.
        self.stdout.write(
            f"Requesting {len(keys)} screenshot(s), {delay:g}s apart. To check or "
            f"retry them: ./manage.py render_scenes {' '.join(keys)}"
        )
        try:
            # force: these scenes just changed, so no current render can exist.
            call_command(
                "render_scenes", *keys, force=True, delay=delay, stdout=self.stdout
            )
        except CommandError as error:
            self.stdout.write(
                f"Scenes loaded, but some screenshot requests failed: {error}"
            )
