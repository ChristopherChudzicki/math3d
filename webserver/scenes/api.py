import json
import logging
import re
from typing import Any

from django.conf import settings
from django.db import DatabaseError
from django.db.models import Exists, F, OuterRef
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Query, Router, Status
from ninja.errors import HttpError
from ninja.pagination import LimitOffsetPagination, paginate

from main.ninja_auth import (
    scenes_read_token_auth,
    scenes_write_token_auth,
    session_auth,
)
from scenes.legacy_scene_utils.migrate_scene import (
    TranslationTimeout,
    UntranslatableScene,
    legacy_title,
    migrate_scene,
)
from scenes.models import SCENE_KEY_PATTERN, LegacyScene, Scene
from scenes.schemas import (
    LegacySceneInSchema,
    LegacySceneOutSchema,
    MiniSceneSchema,
    SceneCreateSchema,
    SceneFilterSchema,
    SceneMetaSchema,
    SceneNotFoundSchema,
    ScenePatchSchema,
    SceneSchema,
)
from scenes.screenshots import save_content_change, schedule_render
from scenes.throttle import scene_creation_throttle

logger = logging.getLogger(__name__)

scenes_router = Router()
me_router = Router()
examples_router = Router()


def _require_owner(scene: Scene, request, action: str) -> None:
    """Raise 403 unless the requester owns the scene."""
    if scene.author_id != request.user.id:
        raise HttpError(403, f"You do not have permission to {action} this scene.")


def record_access(key: str) -> None:
    """Count and date an open of ``key``, on its Scene and LegacyScene rows.

    Counts every GET, whoever sends it: a cull would trust an old
    ``last_accessed``, so a missed open is worse than an extra one.
    """
    # .update() skips Scene.save()'s full_clean() and modified_date bump.
    opened = {
        "times_accessed": F("times_accessed") + 1,
        "last_accessed": timezone.now(),
    }
    try:
        Scene.objects.filter(key=key).update(**opened)
        LegacyScene.objects.filter(key=key).update(**opened)
    except DatabaseError:
        logger.exception("Could not record an open of scene %s", key)


@me_router.get(
    "/scenes/",
    response=list[MiniSceneSchema],
    auth=[scenes_read_token_auth, session_auth],
    by_alias=True,
)
@paginate(LimitOffsetPagination)
def my_scenes(request, filters: SceneFilterSchema = Query(...)):
    # -id breaks modified_date ties so pages don't overlap or skip scenes.
    scenes = Scene.objects.filter(author_id=request.user.id)
    return filters.filter(scenes).order_by("-modified_date", "-id")


@examples_router.get(
    "/scenes/", response=list[MiniSceneSchema], auth=None, by_alias=True
)
@paginate(LimitOffsetPagination)
def example_scenes(request):
    return Scene.objects.filter(example__isnull=False).order_by("example__position")


@scenes_router.post(
    "/",
    response={201: SceneSchema},
    auth=None,
    throttle=scene_creation_throttle,
    by_alias=True,
)
def create_scene(request, payload: SceneCreateSchema):
    # Sets request.user from a bearer token and raises on a bad one. Called
    # here because listing it in `auth` would refuse an anonymous request.
    scenes_write_token_auth(request)
    author = request.user if request.user.is_authenticated else None
    scene = Scene(
        items=[item.model_dump(mode="json") for item in payload.items],
        item_order=payload.item_order,
        archived=payload.archived,
        author=author,
    )
    if payload.title is not None:
        scene.title = payload.title
    scene.save()  # full_clean() re-validates items (defense in depth)
    schedule_render(scene)
    return Status(201, scene)


@scenes_router.get("/{key}/meta/", response=SceneMetaSchema, auth=None)
def get_scene_meta(request, key: str):
    """Title and indexability lookup for the app's edge Worker. Unlike
    ``get_scene``, it never increments ``times_accessed`` or migrates a legacy
    key.

    200 for every scene ``get_scene`` serves, 404 for an unknown key. A legacy
    scene ``get_scene`` can't serve (its migration fails: 500; it has math
    or a color the API refuses, or its translation times out: 404) still gets 200 here,
    with the title its migration would give it.
    """
    # A legacy key outside the pattern never migrates, so get_scene 404s it.
    if not re.match(SCENE_KEY_PATTERN, key):
        raise Http404
    scene = (
        Scene.objects.filter(key=key)
        .only("title")
        .annotate(
            is_indexable=Exists(Scene.objects.indexable().filter(pk=OuterRef("pk")))
        )
        .first()
    )
    if scene is not None:
        return {"title": scene.title, "indexable": scene.is_indexable}
    # Reads the title only: checking that migration succeeds means migrating.
    legacy = (
        LegacyScene.objects.filter(key=key)
        .values("dehydrated__metadata__title")
        .first()
    )
    if legacy is None:
        raise Http404
    title = legacy["dehydrated__metadata__title"]
    return {
        "title": legacy_title({} if title is None else {"title": title}),
        "indexable": False,
    }


@scenes_router.get(
    "/{key}/",
    response={200: SceneSchema, 404: SceneNotFoundSchema},
    auth=None,
    by_alias=True,
)
def get_scene(request, key: str):
    # First, so an open that ends in an error below still counts. Not after
    # reading `legacy`: migrate_scene would copy its old count over the Scene's.
    record_access(key)
    legacy = LegacyScene.objects.filter(key=key).first()
    if (
        legacy is not None
        and not Scene.objects.filter(key=key, is_legacy=False).exists()
    ):
        # v0 parity: re-migrate on every legacy-key GET, unless the row has been
        # taken over (a seed file, a verified translation).
        try:
            migrate_scene(
                legacy, time_limit_seconds=settings.LEGACY_TRANSLATION_TIME_LIMIT
            )
        except UntranslatableScene:
            pass  # Its stored copy is deleted, so it 404s.
        except TranslationTimeout:
            # Serves the stored copy, or 404s.
            logger.exception("Translating legacy scene %s timed out", key)
        except Exception:
            # A translator bug shouldn't break a scene that migrated before.
            if not Scene.objects.filter(key=key).exists():
                raise
            logger.exception("Serving the stored copy of legacy scene %s", key)

    scene = Scene.objects.filter(key=key).first()
    if scene is None:
        return Status(404, {"detail": "Not Found", "legacyOnly": legacy is not None})
    return scene


@scenes_router.patch(
    "/{key}/",
    response=SceneSchema,
    # Token first: session_auth raises 403 without a CSRF token, ending the list.
    auth=[scenes_write_token_auth, session_auth],
    by_alias=True,
)
def update_scene(request, key: str, payload: ScenePatchSchema):
    scene = get_object_or_404(Scene, key=key)
    _require_owner(scene, request, "modify")
    data = payload.dict(exclude_unset=True)
    if "items" in data:
        scene.items = [item.model_dump(mode="json") for item in payload.items]
    if "item_order" in data:
        scene.item_order = data["item_order"]
    if "title" in data:
        scene.title = data["title"]
    if "archived" in data:
        scene.archived = data["archived"]
    # Only content edits change the rendered PNG; a title/archived-only patch
    # must not burn a render slot (bulk archive/rename would drain the cap).
    if data.keys() & {"items", "item_order"}:
        save_content_change(scene)
    else:
        scene.save()
    return scene


@scenes_router.delete("/{key}/", response={204: None}, auth=session_auth)
def delete_scene(request, key: str):
    scene = get_object_or_404(Scene, key=key)
    _require_owner(scene, request, "delete")
    scene.delete()
    return Status(204, None)  # matches authentication/api.py's Status(204, None)


legacy_router = Router()


def _stamp_creation_date(dehydrated: Any) -> None:
    """Date a posted legacy scene by the server's clock, not the client's:
    migrate_scene turns creationDate into all three of the Scene's dates."""
    metadata = dehydrated.get("metadata") if isinstance(dehydrated, dict) else None
    if isinstance(metadata, dict):
        # JSON-encoded, as the legacy client stores JSON.stringify(new Date()).
        now = timezone.now().isoformat(timespec="milliseconds")
        metadata["creationDate"] = json.dumps(now.replace("+00:00", "Z"))


@legacy_router.post(
    "/",
    response={201: LegacySceneOutSchema},
    auth=None,
    throttle=scene_creation_throttle,
)
def create_legacy(request, payload: LegacySceneInSchema):
    _stamp_creation_date(payload.dehydrated)
    scene = LegacyScene.objects.create(dehydrated=payload.dehydrated)
    return Status(201, scene)


@legacy_router.get("/{key}/", response=LegacySceneOutSchema, auth=None)
def get_legacy(request, key: str):
    scene = get_object_or_404(LegacyScene, key=key)
    record_access(key)
    return scene
