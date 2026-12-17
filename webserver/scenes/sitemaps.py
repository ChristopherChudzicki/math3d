from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.sitemaps import Sitemap

from scenes.models import Scene


class SceneSitemap(Sitemap):
    """Searchable scenes, located on the app's origin: the app's Worker serves
    this sitemap as its own, though the API host renders it."""

    def get_domain(self, site=None):
        return urlsplit(settings.APP_BASE_URL).netloc

    def get_protocol(self, protocol=None):
        return urlsplit(settings.APP_BASE_URL).scheme

    def items(self):
        return (
            Scene.objects.filter(searchable=True)
            .only("key", "content_modified_date")
            .order_by("id")
        )

    def location(self, item):
        return f"/{item.key}"

    def lastmod(self, item):
        return item.content_modified_date
