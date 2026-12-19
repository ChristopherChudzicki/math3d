from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.sitemaps import Sitemap
from django.contrib.sitemaps.views import x_robots_tag
from django.template.response import TemplateResponse
from django.urls import reverse

from scenes.models import Scene


class SceneSitemap(Sitemap):
    """Indexable scenes, located on the app's origin: the app's Worker serves
    this sitemap as its own, though the API host renders it."""

    def get_domain(self, site=None):
        return urlsplit(settings.APP_BASE_URL).netloc

    def get_protocol(self, protocol=None):
        return urlsplit(settings.APP_BASE_URL).scheme

    def items(self):
        return (
            Scene.objects.indexable()
            .only("key", "content_modified_date")
            .order_by("id")
        )

    def location(self, item):
        return f"/{item.key}"

    def lastmod(self, item):
        return item.content_modified_date


@x_robots_tag
def scene_sitemap_index(request):
    """An index of SceneSitemap's parts (its paginator's pages), on the app's
    origin. Django's ``views.index`` would build them from the ``Site`` row."""
    scenes = SceneSitemap()
    part = f"{scenes.get_protocol()}://{scenes.get_domain()}" + reverse(
        "scene-sitemap-part"
    )
    return TemplateResponse(
        request,
        "sitemap_index.xml",
        {
            "sitemaps": [
                {"location": f"{part}?p={n}"} for n in scenes.paginator.page_range
            ]
        },
        content_type="application/xml",
    )
