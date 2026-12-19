import datetime
from xml.etree import ElementTree

import pytest
from django.test import Client

from scenes.factories import SceneFactory
from scenes.sitemaps import SceneSitemap

NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}

pytestmark = pytest.mark.django_db


def test_lists_only_indexable_scenes_on_the_app_origin(settings):
    settings.APP_BASE_URL = "https://www.math3d.test"
    # Distinct from modified_date, which also defaults to now.
    listed = SceneFactory.create(
        indexable=True,
        content_modified_date=datetime.datetime(2020, 1, 2, tzinfo=datetime.UTC),
    )
    SceneFactory.create()

    resp = Client().get("/sitemap-scenes-part.xml")

    assert resp.status_code == 200
    urls = ElementTree.fromstring(resp.content).findall("sm:url", NS)
    assert [
        (
            url.findtext("sm:loc", namespaces=NS),
            url.findtext("sm:lastmod", namespaces=NS),
        )
        for url in urls
    ] == [(f"https://www.math3d.test/{listed.key}", "2020-01-02")]


def test_index_lists_each_page_on_the_app_origin(settings, monkeypatch):
    settings.APP_BASE_URL = "https://www.math3d.test"
    monkeypatch.setattr(SceneSitemap, "limit", 1)
    SceneFactory.create_batch(2, indexable=True)

    resp = Client().get("/sitemap-scenes.xml")

    assert resp.status_code == 200
    assert resp["Content-Type"] == "application/xml"
    assert "noindex" in resp["X-Robots-Tag"]
    root = ElementTree.fromstring(resp.content)
    assert [loc.text for loc in root.findall("sm:sitemap/sm:loc", NS)] == [
        "https://www.math3d.test/sitemap-scenes-part.xml?p=1",
        "https://www.math3d.test/sitemap-scenes-part.xml?p=2",
    ]
