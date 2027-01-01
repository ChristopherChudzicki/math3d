from datetime import datetime
from typing import Annotated, Any

from ninja import Field, FilterLookup, FilterSchema, Schema
from pydantic import ConfigDict

from scenes.schemas.math_items import MathItem

# Titles are single-line; blank means untitled.
SceneTitle = Annotated[str, Field(pattern=r"^[^\r\n]*$")]
# Scene.items and item_order aren't blank=True, so full_clean() rejects [] and {}.
SceneItems = Annotated[list[MathItem], Field(min_length=1)]
SceneItemOrder = Annotated[dict[str, list[str]], Field(min_length=1)]


class _AuthoredSceneSchema(Schema):
    """Shared config + author resolver for the scene output schemas
    (`author` is the FK's id, resolved off `author_id`)."""

    model_config = ConfigDict(populate_by_name=True)

    @staticmethod
    def resolve_author(obj) -> int | None:
        return obj.author_id


class MiniSceneSchema(_AuthoredSceneSchema):
    title: str | None = None
    key: str
    author: int | None = None
    created_date: datetime = Field(alias="createdDate")
    modified_date: datetime = Field(alias="modifiedDate")
    archived: bool
    image_url: str | None = Field(alias="imageUrl")

    @staticmethod
    def resolve_image_url(obj) -> str | None:
        # Imported here: scenes.screenshots imports scenes.models, which imports
        # this package (via scenes.validators).
        from scenes.screenshots import scene_image_url

        return scene_image_url(obj.key, obj.screenshot_version)


class SceneMetaSchema(Schema):
    """The read-only meta endpoint's shape, for the app's edge Worker."""

    title: str | None = None
    # Scene.objects.indexable(); the Worker sends noindex when false.
    indexable: bool


class SceneSchema(_AuthoredSceneSchema):
    items: list[MathItem]
    item_order: dict[str, list[str]] = Field(alias="itemOrder")
    title: str | None = None
    key: str
    author: int | None = None
    created_date: datetime = Field(alias="createdDate")
    modified_date: datetime = Field(alias="modifiedDate")
    archived: bool
    is_legacy: bool = Field(alias="isLegacy")


class SceneNotFoundSchema(Schema):
    detail: str
    # A scene made on the old version of Math3d, which still opens it, that
    # couldn't be translated.
    legacy_only: bool = Field(alias="legacyOnly")


class SceneCreateSchema(Schema):
    # populate_by_name + aliases so the endpoint accepts camelCase request bodies.
    model_config = ConfigDict(populate_by_name=True)

    items: SceneItems
    item_order: SceneItemOrder = Field(alias="itemOrder")
    title: SceneTitle | None = None
    archived: bool = False


class ScenePatchSchema(Schema):
    # Partial-update schema (NOT ninja.PatchDict). Presence is detected via
    # `exclude_unset` in the handler, so `items`/`item_order` use non-nullable
    # defaults rather than `Optional[...] = None`. This is deliberate for
    # strictness: a non-nullable field rejects an explicit `items: null` (or
    # `itemOrder: null`) in the body with a 422 instead of silently no-op'ing.
    # (Historically this also dodged an openapi-generator-cli v7.2.0 bug that
    # degraded the `anyOf: [<array-of-$ref>, null]` union to `null` in the
    # client; v7.23.0 resolves that union correctly, so only the strictness
    # rationale remains.)
    model_config = ConfigDict(populate_by_name=True)

    items: SceneItems = Field(default_factory=list)
    item_order: SceneItemOrder = Field(default_factory=dict, alias="itemOrder")
    title: SceneTitle | None = None
    archived: bool | None = None


class SceneFilterSchema(FilterSchema):
    title: Annotated[str | None, FilterLookup("title__icontains")] = None
    archived: bool | None = None  # exact; ignore_none default skips when absent


class LegacySceneInSchema(Schema):
    dehydrated: Any


class LegacySceneOutSchema(Schema):
    key: str
    dehydrated: Any
