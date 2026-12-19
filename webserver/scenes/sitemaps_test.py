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

    resp = Client().get("/sitemap-scenes.xml")

    assert resp.status_code == 200
    urls = ElementTree.fromstring(resp.content).findall("sm:url", NS)
    assert [
        (
            url.findtext("sm:loc", namespaces=NS),
            url.findtext("sm:lastmod", namespaces=NS),
        )
        for url in urls
    ] == [(f"https://www.math3d.test/{listed.key}", "2020-01-02")]


@pytest.mark.parametrize(
    ("limit", "logged"),
    [
        (2, []),
        (1, ["The scene sitemap has 2 pages; robots.txt names only the first"]),
    ],
    ids=["at the limit", "past it"],
)
def test_reports_scenes_past_the_first_page(monkeypatch, sentry_events, limit, logged):
    monkeypatch.setattr(SceneSitemap, "limit", limit)
    SceneFactory.create_batch(2, indexable=True)

    Client().get("/sitemap-scenes.xml")

    assert [e["logentry"]["formatted"] for e in sentry_events] == logged
