import logging
from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.sitemaps import Sitemap

from scenes.models import Scene

logger = logging.getLogger(__name__)


class SceneSitemap(Sitemap):
    """Indexable scenes, located on the app's origin: the app's Worker serves
    this sitemap as its own, though the API host renders it. Lists only the
    first ``limit`` scenes; past that, a sitemap index is needed."""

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

    def get_urls(self, page=1, site=None, protocol=None):
        pages = self.paginator
        if pages.num_pages > 1:
            # An error, so it reaches Sentry: the scenes past the first page
            # are silently missing from the sitemap.
            logger.error(
                "The scene sitemap lists %d of %d indexable scenes",
                self.limit,
                pages.count,
            )
        return super().get_urls(page=page, site=site, protocol=protocol)
