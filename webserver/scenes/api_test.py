import copy
import datetime
import json
import re
import time
from typing import Any
from unittest import mock
from urllib.parse import parse_qs, urlsplit

import pydantic
import pytest
from django.core.exceptions import ValidationError
from django.db import DatabaseError
from django.db.models import QuerySet
from django.test import Client

from authentication.factories import CustomUserFactory, issue_access_token
from authentication.oauth_server import SCENES_READ_SCOPE
from main.api import MAX_ERRORS_LISTED
from scenes.factories import ExampleSceneFactory, SceneFactory
from scenes.legacy_scene_utils.migrate_scene import (
    UntranslatableScene,
    migrate_scene,
    translate_legacy_scene,
)
from scenes.math_refusals import REFUSED_METRIC
from scenes.models import LegacyScene, Scene
from scenes.schemas.colors import COLOR_ERROR
from scenes.schemas.math_items import MathText
from scenes.tests.data import default_scene

SCENES_URL = "/v1/scenes/"
ME_URL = "/v1/me/scenes/"
EXAMPLES_URL = "/v1/examples/scenes/"
LEGACY_URL = "/v1/legacy_scenes/"

LEGACY_DEHYDRATED_FIXTURE: dict[str, Any] = {
    "folders": {},
    "mathSymbols": {},
    "mathGraphics": {},
    "sliderValues": {},
    "sortableTree": {"root": []},
    "metadata": {"creationDate": '"2020-01-01T00:00:00Z"', "title": "Old"},
}

LONG_AGO = datetime.datetime(2020, 1, 1, tzinfo=datetime.UTC)


@pytest.mark.django_db
def test_me_requires_auth():
    assert Client().get(ME_URL).status_code == 403


@pytest.mark.django_db
def test_me_returns_only_my_scenes():
    me = CustomUserFactory.create()
    mine = SceneFactory.create(author=me)
    SceneFactory.create()  # someone else's
    client = Client()
    client.force_login(me)
    body = client.get(ME_URL).json()
    assert [i["key"] for i in body["items"]] == [mine.key]


@pytest.mark.django_db
def test_me_image_url_points_at_the_screenshot_with_cache_buster(settings):
    settings.SCREENSHOTS_ORIGIN = "https://s.math3d.org"
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    [item] = client.get(ME_URL).json()["items"]
    url = urlsplit(item["imageUrl"])
    assert f"{url.scheme}://{url.netloc}{url.path}" == (
        f"https://s.math3d.org/screenshots/scene/{scene.key}.png"
    )
    assert parse_qs(url.query) == {
        "fallback": ["none"],
        "v": [scene.screenshot_version],
    }


@pytest.mark.django_db
def test_me_image_url_is_null_when_screenshots_are_dark(settings):
    settings.SCREENSHOTS_ORIGIN = ""
    me = CustomUserFactory.create()
    SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    [item] = client.get(ME_URL).json()["items"]
    assert item["imageUrl"] is None


@pytest.mark.django_db
def test_me_lists_most_recently_modified_first():
    me = CustomUserFactory.create()
    first, second, third = SceneFactory.create_batch(3, author=me)
    first.save()  # bumps modified_date past the others
    client = Client()
    client.force_login(me)
    body = client.get(ME_URL).json()
    # Neither id order nor created_date order gives this.
    assert [i["key"] for i in body["items"]] == [first.key, third.key, second.key]


@pytest.mark.django_db
def test_me_item_shape_aliases_dates():
    me = CustomUserFactory.create()
    SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    [item] = client.get(ME_URL).json()["items"]
    assert set(item.keys()) == {
        "title",
        "key",
        "author",
        "createdDate",
        "modifiedDate",
        "archived",
        "imageUrl",
    }


@pytest.mark.django_db
def test_me_pages_by_limit_and_offset():
    me = CustomUserFactory.create()
    oldest, _, _ = SceneFactory.create_batch(3, author=me)
    client = Client()
    client.force_login(me)
    body = client.get(ME_URL, {"limit": 2, "offset": 2}).json()
    assert body["count"] == 3
    assert [i["key"] for i in body["items"]] == [oldest.key]


@pytest.mark.django_db
def test_me_title_filter_icontains():
    me = CustomUserFactory.create()
    SceneFactory.create(author=me, title="Alpha Curve")
    SceneFactory.create(author=me, title="Beta Surface")
    client = Client()
    client.force_login(me)
    body = client.get(ME_URL, {"title": "alpha"}).json()
    assert [i["title"] for i in body["items"]] == ["Alpha Curve"]


@pytest.mark.django_db
def test_me_archived_filter():
    me = CustomUserFactory.create()
    SceneFactory.create(author=me, archived=True)
    unarchived = SceneFactory.create(author=me, archived=False)
    client = Client()
    client.force_login(me)
    body = client.get(ME_URL, {"archived": "false"}).json()
    assert [i["key"] for i in body["items"]] == [unarchived.key]


@pytest.mark.django_db
def test_me_absent_archived_returns_all():
    # FilterSchema footgun: an absent param must mean "no filter", not archived=False.
    me = CustomUserFactory.create()
    SceneFactory.create(author=me, archived=True)
    SceneFactory.create(author=me, archived=False)
    client = Client()
    client.force_login(me)
    assert client.get(ME_URL).json()["count"] == 2


@pytest.mark.django_db
def test_examples_lists_only_examples_in_position_order():
    second = ExampleSceneFactory.create(position=20)
    first = ExampleSceneFactory.create(position=10)
    SceneFactory.create()  # not an example
    response = Client().get(EXAMPLES_URL)
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == 2
    assert [i["key"] for i in body["items"]] == [first.scene.key, second.scene.key]


@pytest.mark.django_db
@pytest.mark.parametrize("url", [SCENES_URL, LEGACY_URL])
def test_post_refuses_a_body_over_256_kib_with_413(url):
    body = json.dumps({"pad": "x" * 256 * 1024})
    response = Client().post(url, data=body, content_type="application/json")
    assert response.status_code == 413
    assert response.json() == {"detail": "Request body too large."}
    assert not Scene.objects.exists()
    assert not LegacyScene.objects.exists()


@pytest.mark.django_db
def test_legacy_post_creates_and_returns_201():
    response = Client().post(
        LEGACY_URL,
        data={"dehydrated": {"some": "blob"}},
        content_type="application/json",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["dehydrated"] == {"some": "blob"}
    assert LegacyScene.objects.filter(key=body["key"]).exists()


@pytest.mark.django_db
def test_legacy_post_dates_the_scene_by_the_server_clock():
    # Whole seconds: the stamp truncates to milliseconds, so it can precede now().
    before = datetime.datetime.now(datetime.UTC).replace(microsecond=0)
    response = Client().post(
        LEGACY_URL,
        data={"dehydrated": LEGACY_DEHYDRATED_FIXTURE},
        content_type="application/json",
    )
    after = datetime.datetime.now(datetime.UTC)

    stored = LegacyScene.objects.get(key=response.json()["key"]).dehydrated
    raw_date = stored["metadata"].pop("creationDate")
    assert re.fullmatch(r'"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"', raw_date)
    assert before <= datetime.datetime.fromisoformat(json.loads(raw_date)) <= after
    expected = copy.deepcopy(LEGACY_DEHYDRATED_FIXTURE)
    del expected["metadata"]["creationDate"]
    assert stored == expected


@pytest.mark.django_db
def test_legacy_get_returns_the_stored_scene():
    scene = LegacyScene.objects.create(dehydrated={"a": 1})
    response = Client().get(f"{LEGACY_URL}{scene.key}/")
    assert response.status_code == 200
    assert response.json() == {"key": scene.key, "dehydrated": {"a": 1}}


@pytest.mark.django_db
def test_legacy_list_returns_405():
    assert Client().get(LEGACY_URL).status_code == 405


def _detail(key):
    return f"/v1/scenes/{key}/"


def _meta(key):
    return f"/v1/scenes/{key}/meta/"


@pytest.mark.django_db
@pytest.mark.parametrize("indexable", [False, True])
def test_meta_returns_title_and_indexable(indexable):
    scene = SceneFactory.create(indexable=indexable)
    resp = Client().get(_meta(scene.key))
    assert resp.status_code == 200
    assert resp.json() == {"title": scene.title, "indexable": indexable}


@pytest.mark.django_db
def test_meta_and_the_listings_do_not_record_an_open():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me, last_accessed=LONG_AGO)
    ExampleSceneFactory.create(scene=scene)
    client = Client()
    client.force_login(me)
    client.get(_meta(scene.key))
    for url in (ME_URL, EXAMPLES_URL):
        assert [x["key"] for x in client.get(url).json()["items"]] == [scene.key]
    scene.refresh_from_db()
    assert (scene.times_accessed, scene.last_accessed) == (0, LONG_AGO)


@pytest.mark.django_db
def test_meta_unknown_key_returns_404():
    assert Client().get(_meta("nonexistent")).status_code == 404


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("metadata", "expected"),
    [
        ({"title": "Old"}, "Old"),
        ({"title": "Untitled"}, ""),
        ({}, ""),
    ],
)
def test_meta_unmigrated_legacy_key_returns_its_title_without_migrating(
    metadata, expected
):
    legacy = LegacyScene.objects.create(
        dehydrated={**LEGACY_DEHYDRATED_FIXTURE, "metadata": metadata}
    )
    resp = Client().get(_meta(legacy.key))
    assert resp.status_code == 200
    assert resp.json() == {"title": expected, "indexable": False}
    assert not Scene.objects.filter(key=legacy.key).exists()
    legacy.refresh_from_db()
    assert legacy.times_accessed == 0


@pytest.mark.django_db
def test_meta_prefers_the_scene_row_over_its_legacy_row():
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    scene = SceneFactory.create(key=legacy.key, is_legacy=False)
    assert Client().get(_meta(legacy.key)).json() == {
        "title": scene.title,
        "indexable": False,
    }


@pytest.mark.django_db
def test_meta_legacy_key_outside_key_pattern_returns_404():
    # get_scene skips migrating a key outside SCENE_KEY_PATTERN, then 404s.
    legacy = LegacyScene.objects.create(key="x", dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    assert Client().get(_meta(legacy.key)).status_code == 404
    assert Client().get(_detail(legacy.key)).status_code == 404


@pytest.mark.django_db
def test_scenes_list_returns_405():
    # Scenes are public by link, never listable or searchable.
    assert Client().get(SCENES_URL).status_code == 405


@pytest.mark.django_db
def test_post_anonymous_creates_with_null_author_and_server_key():
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"], "title": "Mine"}
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 201
    out = response.json()
    assert out["author"] is None
    assert out["key"]  # server-generated
    assert out["title"] == "Mine"
    assert out["isLegacy"] is False


@pytest.mark.django_db
def test_post_authenticated_sets_author_to_self():
    me = CustomUserFactory.create()
    client = Client()
    client.force_login(me)
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    out = client.post(SCENES_URL, data=body, content_type="application/json").json()
    assert out["author"] == me.id


@pytest.mark.django_db
def test_post_rejects_malformed_item_with_422():
    data = default_scene()
    data["items"][0]["properties"]["surprise"] = "boom"
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 422


@pytest.mark.django_db
def test_posted_non_ascii_math_is_refused_as_outside_the_grammar():
    data = default_scene()
    data["items"][0]["properties"]["expr"]["rhs"] = "2\\cdot θ"
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert (error["type"], error["ctx"]["reason"]) == ("math_grammar", "non-ascii")


def _body_with_color(item_type: str, color: str) -> dict:
    """A scene whose first item of this type has this color."""
    data = default_scene()
    item = next(x for x in data["items"] if x["type"] == item_type)
    item["properties"]["color"] = color
    return {"items": data["items"], "itemOrder": data["itemOrder"]}


@pytest.mark.django_db
def test_a_surface_with_a_color_expression_can_be_posted_with_a_color_map():
    body = _body_with_color("EXPLICIT_SURFACE", "rainbow")
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 201


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("item_type", "color", "message"),
    [
        ("EXPLICIT_SURFACE", "blurple", "or a color map: rainbow, bluered"),
        ("EXPLICIT_SURFACE", "Rainbow", "Not a color."),
        ("AXIS", "blurple", "hsl(212, 100%, 59%) or a CSS color name. Set"),
        ("AXIS", "rainbow", "rainbow is a color map, which only EXPLICIT_SURFACE,"),
    ],
)
def test_a_posted_color_that_breaks_the_rule_is_refused(item_type, color, message):
    body = _body_with_color(item_type, color)
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["type"] == COLOR_ERROR
    assert error["loc"][-3:] == [item_type, "properties", "color"]
    assert message in error["msg"]


def _body_with_formula(rhs: str) -> dict:
    """A scene whose first item, the explicit surface "1", has this formula."""
    data = default_scene()
    data["items"][0]["properties"]["expr"]["rhs"] = rhs
    return {"items": data["items"], "itemOrder": data["itemOrder"]}


@pytest.mark.django_db
def test_post_refuses_math_outside_the_grammar_naming_item_field_and_position():
    response = Client().post(
        SCENES_URL, data=_body_with_formula("2*x"), content_type="application/json"
    )
    assert response.status_code == 422
    # The editor and the CLI read this shape.
    assert response.json()["detail"] == [
        {
            "type": "math_grammar",
            "loc": [
                *("body", "payload", "items", 0, "EXPLICIT_SURFACE"),
                *("properties", "expr", "rhs"),
            ],
            "msg": "Math text refused at index 1 (grammar)",
            "ctx": {"reason": "grammar", "offset": 1, "excerpt": "2*x"},
        }
    ]
    assert not Scene.objects.exists()


@pytest.mark.django_db
def test_post_lists_and_counts_no_more_than_the_first_errors(sentry_counts):
    body = _body_with_formula("2*x")
    surface = body["items"][0]
    body["items"] = [{**surface, "id": str(n)} for n in range(MAX_ERRORS_LISTED + 1)]
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    listed = [error["loc"][3] for error in response.json()["detail"]]
    assert listed == list(range(MAX_ERRORS_LISTED))
    assert len(sentry_counts(REFUSED_METRIC)) == MAX_ERRORS_LISTED


@pytest.mark.django_db
def test_each_refused_field_is_counted_in_sentry(sentry_counts):
    body = _body_with_formula("2*x")
    Client().post(SCENES_URL, data=body, content_type="application/json")
    Client().post(
        SCENES_URL,
        data=body,
        content_type="application/json",
        headers=_bearer(issue_access_token(_cli_user())),
    )
    by_browser, by_token = sentry_counts(REFUSED_METRIC)
    refused = {
        "item_type": "EXPLICIT_SURFACE",
        "field": "expr.rhs",
        "reason": "grammar",
        "offset": 1,
        "excerpt": "0*a",
    }
    assert by_browser.items() >= {**refused, "by_token": False}.items()
    assert by_token.items() >= {**refused, "by_token": True}.items()


# As the editor's counter masks, in countGrammarBreach.spec.ts.
@pytest.mark.django_db
@pytest.mark.parametrize(
    ("text", "excerpt"),
    [
        pytest.param(
            R"\frac{x_1}{2k}+\sin\left(t\right)*y",
            R"\frac{a_0}{0a}+\sin\left(a\right)*a",
            id="letters and digits, but not the grammar's commands",
        ),
        pytest.param(
            R"C:\Users\sam\notes",
            R"a:\Users\aaa\aaaaa",
            id="a command the grammar lacks, but not the one it stopped at",
        ),
        pytest.param(
            R"\begin{bmatrix}x\end{bmatrix}",
            R"\begin{bmatrix}a\end{bmatrix}",
            id="an environment's content, but not its name",
        ),
        pytest.param(
            "é+Zoë",
            "é+aaa",
            id="letters outside ASCII, but not the character it stopped at",
        ),
        pytest.param(
            "1+" * 80 + R"\nabla" + "+1" * 80,
            "0+" * 50 + R"\nabla" + "+0" * 47,
            id="no more than 100 characters each side of where it stopped",
        ),
    ],
)
def test_the_excerpt_counted_in_sentry_is_masked(sentry_counts, text, excerpt):
    body = _body_with_formula(text)
    Client().post(SCENES_URL, data=body, content_type="application/json")
    [counted] = sentry_counts(REFUSED_METRIC)
    assert counted["excerpt"] == excerpt


@pytest.mark.django_db
def test_post_rejects_empty_items_and_item_order_with_422():
    response = Client().post(
        SCENES_URL,
        data={"items": [], "itemOrder": {}},
        content_type="application/json",
    )
    assert response.status_code == 422
    assert [e["loc"][-1] for e in response.json()["detail"]] == [
        "items",
        "itemOrder",
    ]
    assert not Scene.objects.exists()


@pytest.mark.django_db
def test_post_without_title_creates_untitled_scene():
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    out = Client().post(SCENES_URL, data=body, content_type="application/json").json()
    assert out["title"] == ""


@pytest.mark.django_db
def test_post_rejects_multiline_title_with_422():
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"], "title": "a\nb"}
    response = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert response.status_code == 422
    assert not Scene.objects.exists()


@pytest.mark.django_db
def test_get_returns_full_scene_with_typed_items():
    scene = SceneFactory.create()
    out = Client().get(_detail(scene.key)).json()
    assert {
        "items",
        "itemOrder",
        "title",
        "key",
        "author",
        "createdDate",
        "modifiedDate",
        "archived",
        "isLegacy",
    } <= set(out.keys())
    assert out["items"][0]["type"] == "FOLDER"


@pytest.mark.django_db
def test_get_fills_in_visible_for_a_folder_stored_without_it():
    properties = {"description": "A Folder", "isCollapsed": "false"}
    scene = SceneFactory.create(
        items=[{"id": "f", "type": "FOLDER", "properties": properties}],
        item_order={"main": ["f"], "f": []},
    )
    out = Client().get(_detail(scene.key)).json()
    assert out["items"][0]["properties"]["visible"] is True


@pytest.mark.django_db
def test_get_records_an_open():
    scene = SceneFactory.create(last_accessed=LONG_AGO)
    other = SceneFactory.create(last_accessed=LONG_AGO)
    Client().get(_detail(scene.key))
    scene.refresh_from_db()
    assert scene.times_accessed == 1
    assert scene.last_accessed > LONG_AGO
    other.refresh_from_db()
    assert (other.times_accessed, other.last_accessed) == (0, LONG_AGO)


@pytest.mark.django_db
@pytest.mark.parametrize("base_url", [SCENES_URL, LEGACY_URL])
def test_opening_a_legacy_key_records_it_on_both_rows(base_url):
    legacy = LegacyScene.objects.create(
        dehydrated=LEGACY_DEHYDRATED_FIXTURE, last_accessed=LONG_AGO
    )
    migrate_scene(legacy)
    Scene.objects.update(last_accessed=LONG_AGO)
    assert Client().get(f"{base_url}{legacy.key}/").status_code == 200
    for row in (LegacyScene.objects.get(), Scene.objects.get()):
        assert row.times_accessed == 1
        assert row.last_accessed > LONG_AGO


@pytest.mark.django_db
def test_get_returns_the_scene_when_recording_the_open_fails(monkeypatch):
    logger = mock.Mock()
    monkeypatch.setattr("scenes.api.logger", logger)
    scene = SceneFactory.create()
    monkeypatch.setattr(QuerySet, "update", mock.Mock(side_effect=DatabaseError))
    response = Client().get(_detail(scene.key))
    assert response.status_code == 200
    assert response.json()["key"] == scene.key
    logger.exception.assert_called_once()


@pytest.mark.django_db
def test_get_does_not_bump_modified_date():
    scene = SceneFactory.create()
    before = scene.modified_date
    Client().get(_detail(scene.key))
    scene.refresh_from_db()
    assert scene.modified_date == before  # .update() counter, not save()


@pytest.mark.django_db
def test_get_archived_scene_is_returned():
    scene = SceneFactory.create(archived=True)
    assert Client().get(_detail(scene.key)).status_code == 200


@pytest.mark.django_db
def test_get_legacy_key_migrates_then_returns_scene():
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    response = Client().get(_detail(legacy.key))
    assert response.status_code == 200
    assert response.json()["isLegacy"] is True


@pytest.mark.django_db
def test_get_legacy_key_serves_a_non_legacy_scene_as_is(monkeypatch):
    """A row that stopped being legacy owns its key: its content stays, and an
    open still counts on both rows."""
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    owned = SceneFactory.create(key=legacy.key, is_legacy=False)
    migrate = mock.Mock()
    monkeypatch.setattr("scenes.api.migrate_scene", migrate)
    response = Client().get(_detail(legacy.key))
    assert response.json()["title"] == owned.title
    migrate.assert_not_called()
    for row in (legacy, owned):
        row.refresh_from_db()
        assert row.times_accessed == 1


@pytest.mark.django_db
def test_get_legacy_key_serves_the_stored_scene_when_migration_fails(monkeypatch):
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    migrate_scene(legacy)

    def fail(*args, **kwargs):
        raise ValueError("translator bug")

    monkeypatch.setattr("scenes.api.migrate_scene", fail)
    response = Client().get(_detail(legacy.key))
    assert response.status_code == 200
    assert response.json()["isLegacy"] is True


@pytest.mark.django_db
def test_get_legacy_key_raises_when_migration_fails_with_no_stored_scene(
    monkeypatch,
):
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)

    def fail(*args, **kwargs):
        raise ValueError("translator bug")

    monkeypatch.setattr("scenes.api.migrate_scene", fail)
    with pytest.raises(ValueError):
        Client().get(_detail(legacy.key))


def slow_translation(monkeypatch, settings) -> None:
    """Make every translation outlast the API's time limit."""
    settings.LEGACY_TRANSLATION_TIME_LIMIT = 0.01

    def slow(dehydrated):
        time.sleep(5)
        pytest.fail("translation was not interrupted")

    monkeypatch.setattr(
        "scenes.legacy_scene_utils.migrate_scene.translate_legacy_scene", slow
    )


@pytest.mark.django_db
def test_get_legacy_key_serves_the_stored_scene_when_translation_times_out(
    monkeypatch, settings
):
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    migrate_scene(legacy)
    slow_translation(monkeypatch, settings)
    response = Client().get(_detail(legacy.key))
    assert response.status_code == 200
    assert response.json()["isLegacy"] is True


@pytest.mark.django_db
def test_get_legacy_key_returns_404_when_translation_times_out_with_no_stored_scene(
    monkeypatch, settings
):
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    slow_translation(monkeypatch, settings)
    assert Client().get(_detail(legacy.key)).status_code == 404


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("metadata", "error"),
    [
        ({"title": "Old"}, KeyError),
        ({"title": "Old", "creationDate": '"not a date"'}, ValidationError),
    ],
)
def test_migrate_scene_writes_nothing_when_it_fails(metadata, error):
    legacy = LegacyScene.objects.create(
        dehydrated={**LEGACY_DEHYDRATED_FIXTURE, "metadata": metadata}
    )
    with pytest.raises(error):
        migrate_scene(legacy)
    assert not Scene.objects.filter(key=legacy.key).exists()


@pytest.mark.django_db
def test_get_invalid_legacy_key_returns_404_not_500():
    # A legacy scene with an invalid key must not 500 the GET (constraint blocks creation).
    # IMPORTANT: dehydrated must be a *realistic* blob — migrate_scene()/set_defaults()
    # dereferences dehydrated["sortableTree"], ["metadata"]["title"], ["metadata"]["creationDate"];
    # an empty {} raises KeyError (500) BEFORE the invalid-key ValidationError path is reached.
    # Reuse the dehydrated payload from the existing
    # `test_get_legacy_key_migrates_then_returns_scene` (api_test.py), but with key="a".
    LegacyScene.objects.create(key="a", dehydrated=LEGACY_DEHYDRATED_FIXTURE)
    resp = Client().get(_detail("a"))
    assert resp.status_code == 404


@pytest.mark.django_db
def test_migrate_scene_reraises_non_key_validation_error(monkeypatch):
    # A legacy scene with a valid key but invalid items must fail loudly — the
    # invalid-key skip path must not swallow unrelated validation errors and
    # silently drop the scene (which would surface as a misleading 404).
    legacy = LegacyScene.objects.create(
        dehydrated=copy.deepcopy(LEGACY_DEHYDRATED_FIXTURE)
    )

    def raise_items_error(*args, **kwargs):
        raise ValidationError({"items": ["Invalid math items"]})

    monkeypatch.setattr(Scene.objects, "update_or_create", raise_items_error)
    with pytest.raises(ValidationError):
        migrate_scene(legacy)


# `½` has no ASCII form that reads the same, so the translator leaves it.
NON_ASCII_POINT = {"type": "POINT", "coords": "[½,0,0]"}


def _legacy_with(point: dict) -> LegacyScene:
    return LegacyScene.objects.create(
        dehydrated={**LEGACY_DEHYDRATED_FIXTURE, "mathGraphics": {"p": point}}
    )


def _non_ascii_legacy():
    return _legacy_with(NON_ASCII_POINT)


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("point", "note"),
    [
        (NON_ASCII_POINT, 'ERROR Math text must be ASCII; found "½"'),
        (
            {"type": "POINT", "coords": '"1,2,3"'},
            'ERROR Math text refused at index 0 (grammar) in POINT coords: "1,2,3"',
        ),
        (
            {"type": "POINT", "color": "blurple"},
            (
                "ERROR Not a color. Use hex (#3090ff), rgb(48, 144, 255), "
                "hsl(212, 100%, 59%) or a CSS color name. "
                "Set transparency with `opacity`."
            ),
        ),
    ],
)
def test_get_untranslatable_legacy_key_deletes_its_stale_row_and_returns_404(
    point, note
):
    legacy = _legacy_with(point)
    SceneFactory.create(key=legacy.key, is_legacy=True)
    assert Client().get(_detail(legacy.key)).status_code == 404
    assert not Scene.objects.filter(key=legacy.key).exists()
    legacy.refresh_from_db()
    assert legacy.migration_note == note


@pytest.mark.django_db
def test_get_untranslatable_legacy_key_still_records_an_open():
    legacy = _non_ascii_legacy()
    LegacyScene.objects.update(last_accessed=LONG_AGO)
    Client().get(_detail(legacy.key))
    legacy.refresh_from_db()
    assert legacy.times_accessed == 1
    assert legacy.last_accessed > LONG_AGO


@pytest.mark.django_db
def test_migrate_scene_leaves_a_taken_over_row_of_an_untranslatable_key():
    legacy = _non_ascii_legacy()
    owned = SceneFactory.create(key=legacy.key, is_legacy=False)
    with pytest.raises(UntranslatableScene):
        migrate_scene(legacy)
    assert Scene.objects.filter(pk=owned.pk).exists()


@pytest.mark.django_db
def test_migrate_scene_reraises_a_validation_error_not_only_about_ascii(monkeypatch):
    legacy = LegacyScene.objects.create(dehydrated=LEGACY_DEHYDRATED_FIXTURE)

    def raise_ascii_and_int_errors(*args, **kwargs):
        pydantic.TypeAdapter(tuple[MathText, int]).validate_python(("θ", "x"))

    monkeypatch.setattr(
        "scenes.legacy_scene_utils.migrate_scene.translate_legacy_scene",
        raise_ascii_and_int_errors,
    )
    with pytest.raises(pydantic.ValidationError):
        migrate_scene(legacy)
    legacy.refresh_from_db()
    assert legacy.migration_note == ""


@pytest.mark.django_db
def test_migrate_scene_persists_the_pure_translation():
    dehydrated = copy.deepcopy(LEGACY_DEHYDRATED_FIXTURE)
    translated = translate_legacy_scene(dehydrated)
    assert dehydrated == LEGACY_DEHYDRATED_FIXTURE

    legacy = LegacyScene.objects.create(dehydrated=dehydrated)
    migrate_scene(legacy)
    scene = Scene.objects.get(key=legacy.key)
    assert scene.items == translated.items
    assert scene.item_order == translated.item_order
    assert scene.title == translated.title
    assert translated.creation_date is not None
    assert scene.created_date.isoformat().startswith(translated.creation_date[:19])
    assert scene.modified_date == scene.content_modified_date == scene.created_date


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("legacy_title", "expected"),
    [("Untitled\n", ""), ("Line one\r\nLine two\n", "Line one Line two")],
)
def test_migrate_scene_normalizes_legacy_title(legacy_title, expected):
    dehydrated: dict[str, Any] = copy.deepcopy(LEGACY_DEHYDRATED_FIXTURE)
    dehydrated["metadata"]["title"] = legacy_title
    legacy = LegacyScene.objects.create(dehydrated=dehydrated)
    migrate_scene(legacy)
    assert Scene.objects.get(key=legacy.key).title == expected


@pytest.mark.django_db
def test_patch_author_can_update_title():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    original_items = scene.items
    original_item_order = scene.item_order
    client = Client()
    client.force_login(me)
    out = client.patch(
        _detail(scene.key), data={"title": "Renamed"}, content_type="application/json"
    ).json()
    assert out["title"] == "Renamed"
    # A title-only PATCH must not wipe items/item_order (the default_factory contract).
    scene.refresh_from_db()
    assert scene.items == original_items
    assert scene.item_order == original_item_order


@pytest.mark.django_db
def test_patch_rejects_multiline_title_with_422():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    response = client.patch(
        _detail(scene.key), data={"title": "a\rb"}, content_type="application/json"
    )
    assert response.status_code == 422
    original_title = scene.title
    scene.refresh_from_db()
    assert scene.title == original_title


@pytest.mark.django_db
def test_patch_refuses_items_with_math_outside_the_grammar():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    response = client.patch(
        _detail(scene.key),
        data=_body_with_formula("2*x"),
        content_type="application/json",
    )
    assert response.status_code == 422
    assert [e["type"] for e in response.json()["detail"]] == ["math_grammar"]
    original_items = scene.items
    scene.refresh_from_db()
    assert scene.items == original_items


@pytest.mark.django_db
def test_math_outside_the_grammar_is_neither_saved_nor_returned():
    items = _body_with_formula("2*x")["items"]
    scene = SceneFactory.create(is_legacy=False)
    scene.items = items
    with pytest.raises(ValidationError, match="refused at index 1"):
        scene.save()
    # Written past the model's validation, as a data migration can.
    Scene.objects.filter(pk=scene.pk).update(items=items)
    response = Client(raise_request_exception=False).get(_detail(scene.key))
    assert response.status_code == 500


@pytest.mark.django_db
def test_patch_rejects_empty_items_and_item_order_with_422():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    response = client.patch(
        _detail(scene.key),
        data={"items": [], "itemOrder": {}},
        content_type="application/json",
    )
    assert response.status_code == 422
    assert [e["loc"][-1] for e in response.json()["detail"]] == [
        "items",
        "itemOrder",
    ]
    original = (scene.items, scene.item_order)
    scene.refresh_from_db()
    assert (scene.items, scene.item_order) == original


@pytest.mark.django_db
def test_patch_updates_item_order_only():
    # Pins that the camelCase-aliased `itemOrder` field round-trips through
    # populate_by_name + exclude_unset (the handler keys off the snake_case
    # field name `item_order`).
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    new_order = {"main": ["a", "b"], "a": [], "b": []}
    out = client.patch(
        _detail(scene.key),
        data={"itemOrder": new_order},
        content_type="application/json",
    ).json()
    assert out["itemOrder"] == new_order
    scene.refresh_from_db()
    assert scene.item_order == new_order


@pytest.mark.django_db
def test_patch_ignores_author_field():
    # v0 parity (test_scene_partial_update_no_author_update): `author` is not a
    # writable field. Sending it in the body is silently ignored (extra fields are
    # not forbidden on ScenePatchSchema, and the handler never assigns author), so
    # ownership is unchanged.
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    other = CustomUserFactory.create()
    client = Client()
    client.force_login(me)
    out = client.patch(
        _detail(scene.key),
        data={"title": "Renamed", "author": other.id},
        content_type="application/json",
    ).json()
    assert out["author"] == me.id
    scene.refresh_from_db()
    assert scene.author_id == me.id


@pytest.mark.django_db
def test_patch_anonymous_gets_403():
    scene = SceneFactory.create(author=CustomUserFactory.create())
    response = Client().patch(
        _detail(scene.key), data={"title": "x"}, content_type="application/json"
    )
    assert response.status_code == 403


@pytest.mark.django_db
def test_patch_enforces_csrf():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client(enforce_csrf_checks=True)
    client.force_login(me)

    response = client.patch(
        _detail(scene.key), data={"title": "Renamed"}, content_type="application/json"
    )

    assert response.status_code == 403
    scene.refresh_from_db()
    assert scene.title != "Renamed"


@pytest.mark.django_db
def test_patch_non_author_gets_403_with_well_formed_body():
    # Well-formed body so the handler's ownership check is what fires (D11).
    scene = SceneFactory.create(author=CustomUserFactory.create())
    other = CustomUserFactory.create()
    client = Client()
    client.force_login(other)
    response = client.patch(
        _detail(scene.key), data={"title": "x"}, content_type="application/json"
    )
    assert response.status_code == 403


@pytest.mark.django_db
def test_delete_anonymous_gets_403():
    scene = SceneFactory.create(author=CustomUserFactory.create())
    assert Client().delete(_detail(scene.key)).status_code == 403


@pytest.mark.django_db
def test_delete_non_author_gets_403():
    # v0 parity: the ownership check (_require_owner) must fire on DELETE, not just
    # PATCH — a logged-in non-owner cannot delete someone else's scene.
    scene = SceneFactory.create(author=CustomUserFactory.create())
    other = CustomUserFactory.create()
    client = Client()
    client.force_login(other)
    assert client.delete(_detail(scene.key)).status_code == 403
    assert Scene.objects.filter(key=scene.key).exists()


@pytest.mark.django_db
def test_delete_author_gets_204():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    assert client.delete(_detail(scene.key)).status_code == 204
    assert not Scene.objects.filter(key=scene.key).exists()


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _cli_user():
    return CustomUserFactory.create(is_staff=True)


def _unknown_token() -> str:
    return "not-a-token"


def _expired_token() -> str:
    return issue_access_token(_cli_user(), lifetime=datetime.timedelta(seconds=-1))


def _token_with_only_the_read_scope() -> str:
    return issue_access_token(_cli_user(), scopes=SCENES_READ_SCOPE)


def _token_of_a_user_who_is_not_staff() -> str:
    return issue_access_token(CustomUserFactory.create())


def _token_with_no_user() -> str:
    return issue_access_token(None)


@pytest.mark.django_db
@pytest.mark.parametrize(
    "bad_token",
    [
        _unknown_token,
        _expired_token,
        _token_with_only_the_read_scope,
        _token_of_a_user_who_is_not_staff,
        _token_with_no_user,
    ],
)
def test_post_with_a_bad_token_gets_401_and_creates_nothing(bad_token):
    # Not an anonymous scene: a CLI whose login lapsed must hear about it.
    data = default_scene()
    response = Client().post(
        SCENES_URL,
        data={"items": data["items"], "itemOrder": data["itemOrder"]},
        content_type="application/json",
        headers=_bearer(bad_token()),
    )
    assert response.status_code == 401
    assert not Scene.objects.exists()


@pytest.mark.django_db
def test_a_token_with_a_malformed_query_string_gets_400():
    # oauthlib, which reads the token, raises on a query string it can't parse.
    response = Client().patch(
        f"{_detail('any')}?a=%zz",
        data={"title": "x"},
        content_type="application/json",
        headers=_bearer(_unknown_token()),
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_me_with_a_read_token_lists_my_scenes():
    me = _cli_user()
    mine = SceneFactory.create(author=me)
    SceneFactory.create()
    response = Client().get(
        ME_URL, headers=_bearer(issue_access_token(me, scopes=SCENES_READ_SCOPE))
    )
    assert [item["key"] for item in response.json()["items"]] == [mine.key]


@pytest.mark.django_db
def test_me_with_a_write_only_token_gets_401():
    # Writing scenes does not grant reading the list of them.
    response = Client().get(ME_URL, headers=_bearer(issue_access_token(_cli_user())))
    assert response.status_code == 401


@pytest.mark.django_db
def test_patch_with_the_authors_token_updates():
    me = _cli_user()
    scene = SceneFactory.create(author=me)
    response = Client(enforce_csrf_checks=True).patch(
        _detail(scene.key),
        data={"title": "Renamed"},
        content_type="application/json",
        headers=_bearer(issue_access_token(me)),
    )
    assert response.status_code == 200
    scene.refresh_from_db()
    assert scene.title == "Renamed"


@pytest.mark.django_db
def test_patch_with_another_users_token_gets_403():
    scene = SceneFactory.create(author=CustomUserFactory.create())
    response = Client().patch(
        _detail(scene.key),
        data={"title": "x"},
        content_type="application/json",
        headers=_bearer(issue_access_token(_cli_user())),
    )
    assert response.status_code == 403


@pytest.mark.django_db
def test_patch_with_a_bad_token_gets_401():
    # Not the 403 that falling through to session auth would give.
    scene = SceneFactory.create(author=CustomUserFactory.create())
    response = Client().patch(
        _detail(scene.key),
        data={"title": "x"},
        content_type="application/json",
        headers=_bearer(_expired_token()),
    )
    assert response.status_code == 401


@pytest.mark.django_db
def test_delete_with_the_authors_token_gets_403():
    # Tokens create and update only; deleting takes a signed-in browser.
    me = _cli_user()
    scene = SceneFactory.create(author=me)
    response = Client().delete(
        _detail(scene.key), headers=_bearer(issue_access_token(me))
    )
    assert response.status_code == 403
    assert Scene.objects.filter(key=scene.key).exists()


@pytest.mark.django_db(transaction=True)
def test_create_scene_nudges_render_on_commit():
    # transaction=True so on_commit fires as in production (autocommit views).
    # Build the body from default_scene() like the neighboring POST tests — an
    # empty items list would 422 on validation and fail for the wrong reason.
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    with mock.patch("scenes.screenshots.maybe_render") as maybe:
        resp = Client().post(SCENES_URL, data=body, content_type="application/json")
    assert resp.status_code == 201
    key = resp.json()["key"]
    version = Scene.objects.get(key=key).screenshot_version
    maybe.assert_called_once_with(key, version)


def _image_version(client, key: str) -> str:
    """The `v` on the scene's imageUrl in the requester's My Scenes list."""
    [item] = [i for i in client.get(ME_URL).json()["items"] if i["key"] == key]
    return parse_qs(urlsplit(item["imageUrl"]).query)["v"][0]


@pytest.mark.django_db(transaction=True)
def test_render_version_matches_image_url_version(settings):
    # The Worker caches a render for a day only when the version it was
    # rendered for equals the URL's v, so the two must agree exactly, including
    # after the DB round-trip.
    settings.SCREENSHOTS_ORIGIN = "https://s.math3d.org"
    me = CustomUserFactory.create()
    client = Client()
    client.force_login(me)
    data = default_scene()
    body = {"items": data["items"], "itemOrder": data["itemOrder"]}
    with mock.patch("scenes.screenshots.maybe_render") as maybe:
        key = client.post(
            SCENES_URL, data=body, content_type="application/json"
        ).json()["key"]
        assert maybe.call_args.args == (key, _image_version(client, key))
        client.patch(_detail(key), data=body, content_type="application/json")
        assert maybe.call_count == 2
        assert maybe.call_args.args == (key, _image_version(client, key))


@pytest.mark.django_db(transaction=True)
def test_update_scene_nudges_render_on_content_change():
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    data = default_scene()
    before = scene.content_modified_date
    with mock.patch("scenes.screenshots.maybe_render") as maybe:
        resp = client.patch(
            _detail(scene.key),
            data={"items": data["items"], "itemOrder": data["itemOrder"]},
            content_type="application/json",
        )
    assert resp.status_code == 200
    scene.refresh_from_db()
    assert scene.content_modified_date > before
    maybe.assert_called_once_with(scene.key, scene.screenshot_version)


@pytest.mark.django_db(transaction=True)
def test_update_scene_skips_render_on_metadata_only_change():
    # Title/archived don't change the rendered PNG (the frame page draws only the
    # 3D scene), so a metadata-only patch must not burn a render slot.
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    with mock.patch("scenes.screenshots.maybe_render") as maybe:
        resp = client.patch(
            _detail(scene.key),
            data={"title": "Renamed"},
            content_type="application/json",
        )
    assert resp.status_code == 200
    maybe.assert_not_called()


@pytest.mark.django_db
def test_metadata_only_patch_keeps_the_image_url(settings):
    # A rename or archive bumps modified_date but leaves the screenshot alone,
    # so the URL (and the browser's cached image) must stay the same.
    settings.SCREENSHOTS_ORIGIN = "https://s.math3d.org"
    me = CustomUserFactory.create()
    scene = SceneFactory.create(author=me)
    client = Client()
    client.force_login(me)
    [before] = client.get(ME_URL).json()["items"]
    for patch in ({"title": "Renamed"}, {"archived": True}):
        resp = client.patch(
            _detail(scene.key), data=patch, content_type="application/json"
        )
        assert resp.status_code == 200
    [after] = client.get(ME_URL).json()["items"]
    assert after["modifiedDate"] != before["modifiedDate"]
    assert after["imageUrl"] == before["imageUrl"]
