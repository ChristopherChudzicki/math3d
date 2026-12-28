import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest
from django.core.exceptions import ImproperlyConfigured

from main.env import EnvConfig
from main.origins import (
    WORKTREE_PORTS,
    cors_allowed_origins,
    csrf_trusted_origins,
    dev_cors_allowed_origins,
)
from main.sentry import drop_sensitive_frame_locals
from main.test_settings import (
    isolate_environ,
    require_postgres,
    require_test_db_name,
)

SETTINGS_PATH = Path(__file__).parent / "settings.py"

CSRF_MIDDLEWARE = "django.middleware.csrf.CsrfViewMiddleware"

# Every env var settings.py reads — derived from the EnvConfig schema so it
# cannot drift — cleared before each load so ambient values (docker-compose
# env, developer shells) can't leak into the scenario under test.
SETTINGS_ENV_VARS = list(EnvConfig.model_fields)

# Minimal valid deployment environment — deployment is the DEFAULT posture, so
# no flag is needed; tests remove or override entries to exercise each guard.
DEPLOY_ENV = {
    "APP_BASE_URL": "https://app.example.org",
    "CSRF_COOKIE_DOMAIN": ".example.org",
    "DATABASE_URL": "postgres://u:p@db.example.org:5432/math3d",  # pragma: allowlist secret
    "GOOGLE_CLIENT_ID": "deploy-client-id.apps.googleusercontent.com",
    "GOOGLE_CLIENT_SECRET": "deploy-client-secret",  # pragma: allowlist secret
}


def load_settings(monkeypatch, **env_vars):
    """
    Execute settings.py fresh under a fully controlled environment and return
    the resulting module. Guards raising at import time surface as exceptions.
    """
    for var in SETTINGS_ENV_VARS:
        monkeypatch.delenv(var, raising=False)
    for key, value in env_vars.items():
        monkeypatch.setenv(key, value)
    spec = importlib.util.spec_from_file_location(
        "main_settings_under_test", SETTINGS_PATH
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_deployment_hardening_is_the_default(monkeypatch):
    """Secure by default: hardening applies unless a deploy explicitly opts out."""
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    assert loaded.SECURE_SSL_REDIRECT is True
    assert loaded.SECURE_HSTS_SECONDS > 0
    assert loaded.SESSION_COOKIE_SECURE is True
    assert loaded.CSRF_COOKIE_SECURE is True


def test_bare_environment_fails_closed(monkeypatch):
    """
    An entirely unconfigured environment must refuse to boot (it defaults to
    a deployment and trips the required-config guards) rather than silently
    start with dev-grade security (issue #1130). Every missing variable is
    named at once, so a misconfigured deploy is not diagnosed one attempt at
    a time.
    """
    with pytest.raises(ImproperlyConfigured) as exc_info:
        load_settings(monkeypatch)
    message = str(exc_info.value)
    assert "APP_BASE_URL" in message
    assert "CSRF_COOKIE_DOMAIN" in message
    assert "DATABASE_URL" in message


def test_local_dev_opt_out_relaxes_cookie_security(monkeypatch):
    loaded = load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert loaded.SESSION_COOKIE_SECURE is False
    assert loaded.CSRF_COOKIE_SECURE is False
    assert not getattr(loaded, "SECURE_SSL_REDIRECT", False)


def test_deployment_requires_app_base_url(monkeypatch):
    env = {**DEPLOY_ENV}
    del env["APP_BASE_URL"]
    with pytest.raises(ImproperlyConfigured, match="APP_BASE_URL"):
        load_settings(monkeypatch, **env)


def test_deployment_requires_csrf_cookie_domain(monkeypatch):
    """
    Without CSRF_COOKIE_DOMAIN the SPA cannot read the CSRF token and all
    authed mutations fail closed (issue #1130).
    """
    env = {**DEPLOY_ENV}
    del env["CSRF_COOKIE_DOMAIN"]
    with pytest.raises(ImproperlyConfigured, match="CSRF_COOKIE_DOMAIN"):
        load_settings(monkeypatch, **env)


def test_deployment_requires_database_url(monkeypatch):
    """
    Unset, Django falls back to its dummy backend, which boots fine and then
    fails every query — so a deployment must fail at import instead.
    """
    env = {**DEPLOY_ENV}
    del env["DATABASE_URL"]
    with pytest.raises(ImproperlyConfigured, match="DATABASE_URL"):
        load_settings(monkeypatch, **env)


def test_deployment_requires_google_client_id(monkeypatch):
    """
    Empty, Google rejects the authorization request, so a deployment must fail
    at import instead of on the first sign-in.
    """
    env = {**DEPLOY_ENV}
    del env["GOOGLE_CLIENT_ID"]
    with pytest.raises(ImproperlyConfigured, match="GOOGLE_CLIENT_ID"):
        load_settings(monkeypatch, **env)


def test_deployment_requires_google_client_secret(monkeypatch):
    """Google's token endpoint requires the secret for a web client, PKCE or not."""
    env = {**DEPLOY_ENV}
    del env["GOOGLE_CLIENT_SECRET"]
    with pytest.raises(ImproperlyConfigured, match="GOOGLE_CLIENT_SECRET"):
        load_settings(monkeypatch, **env)


@pytest.mark.parametrize("pattern", ["*", ".example.org"])
def test_deployment_refuses_wildcard_allowed_hosts(monkeypatch, pattern):
    """
    allauth accepts a sign-in callback_url on any host ALLOWED_HOSTS matches,
    so a wildcard would let sign-in redirect off-site.
    """
    with pytest.raises(ImproperlyConfigured, match="ALLOWED_HOSTS"):
        load_settings(
            monkeypatch, **DEPLOY_ENV, ALLOWED_HOSTS=f"api.example.org,{pattern}"
        )


def test_a_refused_boot_does_not_print_secrets(monkeypatch):
    """The ImproperlyConfigured message lands in the release log."""
    secret_key = "boot-secret-key-value"  # pragma: allowlist secret
    with pytest.raises(ImproperlyConfigured) as exc_info:
        load_settings(
            monkeypatch, **DEPLOY_ENV, SECRET_KEY=secret_key, ALLOWED_HOSTS="*"
        )
    assert secret_key not in str(exc_info.value)
    assert DEPLOY_ENV["GOOGLE_CLIENT_SECRET"] not in str(exc_info.value)


def test_database_url_configures_the_default_connection(monkeypatch):
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    assert loaded.DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"


def test_dev_without_database_url_configures_no_engine(monkeypatch):
    """
    An empty config is how Django is told to use its dummy backend, which keeps
    DB-free commands (makemigrations, dump_openapi_*) working while any query
    fails loudly.
    """
    loaded = load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert loaded.DATABASES["default"] == {}


def test_default_cache_is_shared_between_worker_processes(monkeypatch):
    """
    The device flow's codes wait in the default cache (ADR-0013). Django's
    per-process default would pass every other test and still lose approvals
    under two gunicorn workers.
    """
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    assert loaded.CACHES["default"]["BACKEND"] not in {
        "django.core.cache.backends.locmem.LocMemCache",
        "django.core.cache.backends.dummy.DummyCache",
    }


def test_csrf_cookie_domain_must_cover_spa_host(monkeypatch):
    """
    Cookie auth only works because the SPA and API share a registrable
    domain; a CSRF_COOKIE_DOMAIN that doesn't cover the SPA host means the
    SPA can never read the CSRF token.
    """
    with pytest.raises(ImproperlyConfigured, match="CSRF_COOKIE_DOMAIN"):
        load_settings(
            monkeypatch, **{**DEPLOY_ENV, "CSRF_COOKIE_DOMAIN": ".unrelated.example"}
        )


def test_rate_limit_disable_rejected_on_a_deployment(monkeypatch):
    """
    DISABLE_ALLAUTH_RATE_LIMITS must be rejected on any deployment, however it
    came to be one (issue #1130).
    """
    with pytest.raises(ImproperlyConfigured, match="DISABLE_ALLAUTH_RATE_LIMITS"):
        load_settings(monkeypatch, **DEPLOY_ENV, DISABLE_ALLAUTH_RATE_LIMITS="True")


def test_rate_limit_disable_allowed_in_local_dev(monkeypatch):
    loaded = load_settings(
        monkeypatch, IS_DEPLOYMENT="False", DISABLE_ALLAUTH_RATE_LIMITS="True"
    )
    assert loaded.ACCOUNT_RATE_LIMITS is False


def test_scene_rate_limit_disable_rejected_on_a_deployment(monkeypatch):
    with pytest.raises(ImproperlyConfigured, match="DISABLE_SCENE_RATE_LIMIT"):
        load_settings(monkeypatch, **DEPLOY_ENV, DISABLE_SCENE_RATE_LIMIT="True")


def test_scene_rate_limit_disable_allowed_in_local_dev(monkeypatch):
    loaded = load_settings(
        monkeypatch, IS_DEPLOYMENT="False", DISABLE_SCENE_RATE_LIMIT="True"
    )
    assert loaded.DISABLE_SCENE_RATE_LIMIT is True


SCENE_LIMIT_DEFAULTS = {
    "SCENE_RATE_LIMIT_POINTS_PER_MINUTE": 30,
    "SCENE_RATE_LIMIT_POINTS_PER_DAY": 300,
    "SCENE_RATE_LIMIT_BYTES_PER_POINT": 128 * 1024,
    "DATA_UPLOAD_MAX_MEMORY_SIZE": 256 * 1024,
}


def test_scene_limit_defaults(monkeypatch):
    loaded = load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert {n: getattr(loaded, n) for n in SCENE_LIMIT_DEFAULTS} == SCENE_LIMIT_DEFAULTS


def test_scene_limits_come_from_the_environment(monkeypatch):
    loaded = load_settings(
        monkeypatch,
        IS_DEPLOYMENT="False",
        # Exactly one body of the maximum size: 1 + 512 / 64.
        SCENE_RATE_LIMIT_POINTS_PER_MINUTE="9",
        SCENE_RATE_LIMIT_POINTS_PER_DAY="90",
        SCENE_RATE_LIMIT_BYTES_PER_POINT="64KiB",
        DATA_UPLOAD_MAX_MEMORY_SIZE="524288",
    )
    assert {n: getattr(loaded, n) for n in SCENE_LIMIT_DEFAULTS} == {
        "SCENE_RATE_LIMIT_POINTS_PER_MINUTE": 9,
        "SCENE_RATE_LIMIT_POINTS_PER_DAY": 90,
        "SCENE_RATE_LIMIT_BYTES_PER_POINT": 64 * 1024,
        "DATA_UPLOAD_MAX_MEMORY_SIZE": 512 * 1024,
    }


@pytest.mark.parametrize("name", SCENE_LIMIT_DEFAULTS)
def test_scene_limits_must_be_positive(monkeypatch, name):
    with pytest.raises(ImproperlyConfigured, match=rf"{name}\n.*greater than 0"):
        load_settings(monkeypatch, IS_DEPLOYMENT="False", **{name: "0"})


@pytest.mark.parametrize(
    "name", ["SCENE_RATE_LIMIT_POINTS_PER_MINUTE", "SCENE_RATE_LIMIT_POINTS_PER_DAY"]
)
def test_scene_rate_limit_must_allow_the_largest_body(monkeypatch, name):
    """Otherwise the largest scenes could never be saved, however long one waits."""
    with pytest.raises(ImproperlyConfigured) as exc_info:
        load_settings(monkeypatch, IS_DEPLOYMENT="False", **{name: "2"})
    message = str(exc_info.value)
    assert f"{name} (2)" in message
    assert "DATA_UPLOAD_MAX_MEMORY_SIZE" in message
    assert "SCENE_RATE_LIMIT_BYTES_PER_POINT" in message


def test_csrf_disable_rejected_on_a_deployment(monkeypatch):
    """
    DISABLE_CSRF exists for one manual test on bare localhost (ADR-0005); a
    deploy reaching real users must refuse to boot with it set.
    """
    with pytest.raises(ImproperlyConfigured, match="DISABLE_CSRF"):
        load_settings(monkeypatch, **DEPLOY_ENV, DISABLE_CSRF="True")


def test_csrf_disable_removes_the_middleware_in_local_dev(monkeypatch):
    default = load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert CSRF_MIDDLEWARE in default.MIDDLEWARE  # else the assertion below is vacuous
    loaded = load_settings(monkeypatch, IS_DEPLOYMENT="False", DISABLE_CSRF="True")
    assert CSRF_MIDDLEWARE not in loaded.MIDDLEWARE


def test_local_dev_unions_explicit_cors_origins_with_defaults(monkeypatch):
    """
    A local CORS override (e.g. trusting the legacy frontend's dev server)
    must extend the derived defaults, not replace them — otherwise setting it
    silently un-trusts the main dev frontend and worktree ports.
    """
    loaded = load_settings(
        monkeypatch,
        IS_DEPLOYMENT="False",
        APP_BASE_URL="http://math3d.localhost:3000",
        CORS_ALLOWED_ORIGINS="http://localhost:3141",
    )
    assert "http://localhost:3141" in loaded.CORS_ALLOWED_ORIGINS
    assert "http://math3d.localhost:3000" in loaded.CORS_ALLOWED_ORIGINS


def test_deployment_cors_origins_are_exactly_the_explicit_config(monkeypatch):
    loaded = load_settings(
        monkeypatch, **DEPLOY_ENV, CORS_ALLOWED_ORIGINS="https://app.example.org"
    )
    assert loaded.CORS_ALLOWED_ORIGINS == ["https://app.example.org"]


def test_app_base_url_must_be_a_bare_origin(monkeypatch):
    """
    APP_BASE_URL is used verbatim as a CORS/CSRF origin, and a browser's
    Origin header never carries a path — a path-bearing or scheme-less value
    would boot fine and then silently fail every credentialed request.
    """
    for bad in ["https://app.example.org/app", "app.example.org"]:
        with pytest.raises(ImproperlyConfigured, match="APP_BASE_URL"):
            load_settings(monkeypatch, IS_DEPLOYMENT="False", APP_BASE_URL=bad)


def test_csrf_cookie_domain_coverage_is_case_insensitive(monkeypatch):
    """Domain matching is case-insensitive; unusual casing must not fail boot."""
    loaded = load_settings(
        monkeypatch, **{**DEPLOY_ENV, "CSRF_COOKIE_DOMAIN": ".Example.org"}
    )
    assert loaded.CSRF_COOKIE_DOMAIN == ".Example.org"


def test_csrf_cookie_domain_covers_subdomains_without_leading_dot(monkeypatch):
    """
    Browsers ignore a leading dot on the cookie Domain attribute (RFC 6265):
    'example.org' covers app.example.org just like '.example.org' does.
    """
    loaded = load_settings(
        monkeypatch, **{**DEPLOY_ENV, "CSRF_COOKIE_DOMAIN": "example.org"}
    )
    assert loaded.CSRF_COOKIE_DOMAIN == "example.org"


def test_app_base_url_trailing_slash_is_normalized(monkeypatch):
    """
    A trailing slash on APP_BASE_URL must not corrupt the CSRF/CORS origins
    derived from it (issue #829): a browser's Origin header never carries a
    path, so an un-stripped trailing slash would silently fail to match.
    """
    loaded = load_settings(
        monkeypatch, IS_DEPLOYMENT="False", APP_BASE_URL="http://math3d.localhost:3000/"
    )
    assert loaded.APP_BASE_URL == "http://math3d.localhost:3000"
    assert "http://math3d.localhost:3000" in loaded.CSRF_TRUSTED_ORIGINS


def test_dev_cors_origins_cover_app_and_worktree_ports():
    """
    Locally the one docker backend serves the main checkout's frontend plus
    git-worktree frontends on sibling ports, all of which must be
    CORS-trusted.
    """
    origins = dev_cors_allowed_origins(
        is_deployment=False,
        app_base_url="http://math3d.localhost:3000",
    )
    worktree_origins = [f"http://math3d.localhost:{port}" for port in WORKTREE_PORTS]
    assert worktree_origins  # else the equality below is vacuous
    assert origins == ["http://math3d.localhost:3000", *worktree_origins]


def test_dev_cors_origins_empty_on_a_deployment():
    """A deployment must configure CORS origins explicitly."""
    origins = dev_cors_allowed_origins(
        is_deployment=True,
        app_base_url="https://app.example.org",
    )
    assert origins == []


def test_dev_cors_origins_empty_without_app_base_url():
    origins = dev_cors_allowed_origins(is_deployment=False, app_base_url="")
    assert origins == []


def test_cors_origins_union_adds_configured_without_dropping_dev():
    """
    A configured origin (e.g. the legacy math3d-react frontend) must add to,
    not replace, the dev defaults — and duplicates collapse.
    """
    origins = cors_allowed_origins(
        configured=["http://localhost:3141", "http://math3d.localhost:3000"],
        dev=["http://math3d.localhost:3000", "http://math3d.localhost:3002"],
    )
    assert origins == [
        "http://localhost:3141",
        "http://math3d.localhost:3000",
        "http://math3d.localhost:3002",
    ]


def test_settings_wire_csrf_trust_from_cors_origins(monkeypatch):
    """
    Pins that settings.py actually derives CSRF trust via
    csrf_trusted_origins — the function tests alone would stay green if the
    wiring broke. Needs an APP_BASE_URL, which the suite's own settings do not
    have: without one both lists are empty and the assertion says nothing.
    """
    loaded = load_settings(
        monkeypatch, IS_DEPLOYMENT="False", APP_BASE_URL="http://math3d.localhost:3000"
    )
    assert loaded.CORS_ALLOWED_ORIGINS  # else the assertion below is vacuous
    assert set(loaded.CORS_ALLOWED_ORIGINS) <= set(loaded.CSRF_TRUSTED_ORIGINS)


def test_deployment_csrf_trust_ignores_cors_origins():
    """
    Adding a read-only CORS consumer on a deployment must not grant it
    CSRF-trusted write access.
    """
    origins = csrf_trusted_origins(
        is_deployment=True,
        app_base_url="https://app.example.org",
        cors_allowed_origins=["https://app.example.org", "https://partner.example"],
    )
    assert origins == ["https://app.example.org"]


def test_local_csrf_trust_covers_cors_origins():
    """
    Local worktree frontends on alternate ports make credentialed writes, so
    every CORS origin must also pass Django's CSRF origin check.
    """
    origins = csrf_trusted_origins(
        is_deployment=False,
        app_base_url="http://math3d.localhost:3000",
        cors_allowed_origins=[
            "http://math3d.localhost:3000",
            "http://math3d.localhost:3002",
        ],
    )
    assert origins == [
        "http://math3d.localhost:3000",
        "http://math3d.localhost:3002",
    ]


def test_deployment_credentialed_cors_is_exactly_the_spa_origin(monkeypatch):
    """
    Adding a read-only CORS consumer on a deployment must not let it make
    credentialed requests — same principle as CSRF trust (issue #1184).
    """
    loaded = load_settings(
        monkeypatch, **DEPLOY_ENV, CORS_ALLOWED_ORIGINS="https://legacy.example.org"
    )
    assert loaded.CREDENTIALED_CORS_ORIGINS == ["https://app.example.org"]
    assert "https://legacy.example.org" in loaded.CORS_ALLOWED_ORIGINS


def test_dev_credentialed_cors_covers_all_cors_origins(monkeypatch):
    """
    Local worktree frontends (and any explicitly configured dev origins) make
    credentialed requests, so in dev every CORS origin keeps credentials.
    """
    loaded = load_settings(
        monkeypatch,
        IS_DEPLOYMENT="False",
        APP_BASE_URL="http://math3d.localhost:3000",
        CORS_ALLOWED_ORIGINS="http://localhost:3141",
    )
    assert set(loaded.CORS_ALLOWED_ORIGINS) <= set(loaded.CREDENTIALED_CORS_ORIGINS)


def test_local_csrf_trust_handles_unset_app_base_url():
    origins = csrf_trusted_origins(
        is_deployment=False,
        app_base_url="",
        cors_allowed_origins=["http://math3d.localhost:3000"],
    )
    assert origins == ["http://math3d.localhost:3000"]


@pytest.mark.parametrize(
    ("database_url", "expected"),
    [
        ("", "DATABASE_URL is not set"),
        ("sqlite:////tmp/db.sqlite3", "DATABASE_URL resolved to"),
    ],
)
def test_require_postgres_rejects_sqlite(database_url, expected):
    """
    The two cases report differently because an unset DATABASE_URL needs
    different remediation than one explicitly pointing elsewhere. The accepting
    case needs no test: it runs at settings import, so inverting it goes red.
    """
    with pytest.raises(ImproperlyConfigured) as exc_info:
        require_postgres("django.db.backends.sqlite3", database_url)
    assert expected in str(exc_info.value)


def test_require_test_db_name_rejects_an_unprefixed_name():
    """
    Django autoclobbers whatever it is given, so accepting the dev database's
    own name here would drop it. The accepting case runs at settings import
    whenever TEST_DB_NAME is set, so inverting it goes red.
    """
    with pytest.raises(ImproperlyConfigured, match="must start with 'test_'"):
        require_test_db_name("math3d")


def test_screenshots_config_reads_env_and_caps(monkeypatch):
    module = load_settings(
        monkeypatch,
        **DEPLOY_ENV,
        SCREENSHOTS_ORIGIN="https://s.math3d.org",
        RENDER_SECRET="shh",  # pragma: allowlist secret
    )
    assert module.SCREENSHOTS_ORIGIN == "https://s.math3d.org"
    assert module.RENDER_SECRET == "shh"  # pragma: allowlist secret
    assert module.RENDER_MONTHLY_CAP == 1500
    assert module.RENDER_DAILY_CAP == 150


def test_sentry_not_initialized_without_a_dsn(monkeypatch):
    """Dev, CI, and tests run with no DSN — init must be a no-op there."""
    init_calls = []
    monkeypatch.setattr("sentry_sdk.init", lambda **kwargs: init_calls.append(kwargs))
    load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert init_calls == []


def test_sentry_initialized_with_full_tracing(monkeypatch):
    init_calls = []
    monkeypatch.setattr("sentry_sdk.init", lambda **kwargs: init_calls.append(kwargs))
    load_settings(
        monkeypatch,
        IS_DEPLOYMENT="False",
        SENTRY_DSN="https://abc123@o1.ingest.sentry.io/42",
        APP_VERSION="1.2.3",
    )
    assert len(init_calls) == 1
    kwargs = init_calls[0]
    assert kwargs["traces_sample_rate"] == 1.0
    assert kwargs["environment"] == "production"
    assert kwargs["release"] == "1.2.3"
    assert kwargs["dsn"] == "https://abc123@o1.ingest.sentry.io/42"
    assert kwargs["before_send"] is drop_sensitive_frame_locals


def test_isolate_environ_pins_the_suites_environment():
    """
    Only DATABASE_URL survives, and only variables in the EnvConfig schema are
    touched — TEST_DB_NAME is how concurrent suites get their own database.
    Clearing SENTRY_DSN is what keeps the suite from reporting to Sentry.
    """
    database_url = (
        "postgres://u:p@db.example.org:5432/math3d"  # pragma: allowlist secret
    )
    environ = {
        "SENTRY_DSN": "https://abc123@o1.ingest.sentry.io/42",
        "DATABASE_URL": database_url,
        "TEST_DB_NAME": "test_worktree",
    }
    isolate_environ(environ)
    assert environ["DATABASE_URL"] == database_url
    assert environ["TEST_DB_NAME"] == "test_worktree"
    assert "SENTRY_DSN" not in environ
    # Deployment posture would 301 every test-client request via SECURE_SSL_REDIRECT.
    assert environ["IS_DEPLOYMENT"] == "False"


def test_ambient_env_does_not_reach_the_suite():
    """
    The scrub only counts if it runs before main.settings is imported, which
    takes a fresh interpreter to observe: re-executing test_settings.py in
    this one would star-import the already-cached main.settings.
    """
    probe = (
        "import django; django.setup(); from django.conf import settings; "
        "print(f'DISABLE_CSRF={settings.DISABLE_CSRF}')"
    )
    proc = subprocess.run(
        [sys.executable, "-c", probe],
        # `python -c` puts only the cwd on sys.path, and `main` is imported from it.
        cwd=Path(__file__).parent.parent,
        env={
            **os.environ,
            "DISABLE_CSRF": "True",
            "DJANGO_SETTINGS_MODULE": "main.test_settings",
        },
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "DISABLE_CSRF=False" in proc.stdout


def test_dummy_provider_is_development_only(monkeypatch):
    """
    The dummy provider mints a session from an unsigned payload — anyone who can
    reach it can become any user. IS_DEPLOYMENT is the entire guard (ADR-0004,
    "The dummy provider").
    """
    dev = load_settings(monkeypatch, IS_DEPLOYMENT="False")
    assert "allauth.socialaccount.providers.dummy" in dev.INSTALLED_APPS

    deployed = load_settings(monkeypatch, **DEPLOY_ENV)
    assert "allauth.socialaccount.providers.dummy" not in deployed.INSTALLED_APPS


def test_password_urls_are_not_registered():
    """SOCIALACCOUNT_ONLY unregisters allauth's password endpoints
    (allauth/headless/account/urls.py). Pin it: the SPA has no password UI, and
    a stray reachable signup URL would let an account be created that the
    sign-in dialog cannot then log into."""
    from django.urls import NoReverseMatch, reverse

    for name in ("headless:browser:account:login", "headless:browser:account:signup"):
        with pytest.raises(NoReverseMatch):
            reverse(name)


def test_google_token_login_is_not_registered():
    """
    allauth.urls and google.urls mount google/login/token/, a CSRF-exempt view
    that turns a Google ID token into a session; only login and its callback
    are mounted.
    """
    from django.urls import NoReverseMatch, reverse

    reverse("google_callback")
    with pytest.raises(NoReverseMatch):
        reverse("google_login_by_token")


def test_google_app_reads_its_credentials_from_the_environment(monkeypatch):
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    app = loaded.SOCIALACCOUNT_PROVIDERS["google"]["APP"]
    assert app["client_id"] == DEPLOY_ENV["GOOGLE_CLIENT_ID"]
    assert app["secret"] == DEPLOY_ENV["GOOGLE_CLIENT_SECRET"]


def test_deployment_builds_https_redirect_uris(monkeypatch):
    """
    The redirect URI registered with Google is https; this keeps it from
    resting on SECURE_PROXY_SSL_HEADER alone.
    """
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    assert loaded.ACCOUNT_DEFAULT_HTTP_PROTOCOL == "https"


def test_provider_identities_are_never_linked_by_email(monkeypatch):
    """
    Email-based linking would let anyone who controls an address take over the
    matching account. allauth resolves it at two levels: the global setting is
    OR'd with a per-provider EMAIL_AUTHENTICATION key, and a lowercase
    email_authentication inside APP["settings"] short-circuits both
    (socialaccount/adapter.py:351-359). Asserting only the global would pass
    vacuously while a provider-level key silently re-enabled it.
    """
    loaded = load_settings(monkeypatch, **DEPLOY_ENV)
    assert loaded.SOCIALACCOUNT_EMAIL_AUTHENTICATION is False
    assert loaded.SOCIALACCOUNT_EMAIL_AUTHENTICATION_AUTO_CONNECT is False
    google = loaded.SOCIALACCOUNT_PROVIDERS["google"]
    assert "EMAIL_AUTHENTICATION" not in google
    assert "email_authentication" not in google["APP"].get("settings", {})


def test_the_pre_cutover_registration_flag_does_not_open_signup(monkeypatch):
    """Releases before ADR-0004 read ENABLE_REGISTRATION as password signup, so
    a separate variable can open Google signup before deploying, and a rollback
    doesn't reopen password signup."""
    loaded = load_settings(
        monkeypatch, IS_DEPLOYMENT="False", ENABLE_REGISTRATION="true"
    )
    assert loaded.ENABLE_SIGNUP is False
    assert load_settings(
        monkeypatch, IS_DEPLOYMENT="False", ENABLE_SIGNUP="true"
    ).ENABLE_SIGNUP
