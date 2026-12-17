from django.contrib import admin

from scenes import models

admin.site.register(models.RenderDay)
admin.site.register(models.RenderMonth)

# Read-only, or saving a form would write back the values it was opened with,
# over any open since.
ACCESS_FIELDS = ["times_accessed", "last_accessed"]


@admin.register(models.LegacyScene)
class LegacySceneAdmin(admin.ModelAdmin):
    readonly_fields = ACCESS_FIELDS


@admin.register(models.Scene)
class SceneAdmin(admin.ModelAdmin):
    list_display = ["key", "title", "searchable"]
    list_filter = ["searchable"]
    search_fields = ["key", "title"]
    readonly_fields = ACCESS_FIELDS


@admin.register(models.ExampleScene)
class ExampleSceneAdmin(admin.ModelAdmin):
    list_display = ["position", "scene_key", "scene_title"]
    list_select_related = ["scene"]
    # Searches by key or title; a plain select would load every scene.
    autocomplete_fields = ["scene"]

    @admin.display(description="Key", ordering="scene__key")
    def scene_key(self, obj):
        return obj.scene.key

    @admin.display(description="Title", ordering="scene__title")
    def scene_title(self, obj):
        return obj.scene.title
