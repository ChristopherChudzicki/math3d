import datetime
from xml.etree import ElementTree

import pytest
from django.test import Client

from scenes.factories import SceneFactory

NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}


@pytest.mark.django_db
def test_lists_only_searchable_scenes_on_the_app_origin(settings):
    settings.APP_BASE_URL = "https://www.math3d.test"
    listed = SceneFactory.create(
        searchable=True,
        content_modified_date=datetime.datetime(2026, 5, 4, 12, tzinfo=datetime.UTC),
    )
    SceneFactory.create()

    resp = Client().get("/sitemap-scenes.xml")

    assert resp.status_code == 200
    urls = ElementTree.fromstring(resp.content).findall("sm:url", NS)
    assert [
        (
            url.findtext("sm:loc", namespaces=NS),
            url.findtext("sm:lastmod", namespaces=NS),
        )
        for url in urls
    ] == [(f"https://www.math3d.test/{listed.key}", "2026-05-04")]
