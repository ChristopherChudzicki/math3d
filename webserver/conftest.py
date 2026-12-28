import pytest
import sentry_sdk
from django.conf import settings
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from main.sentry import init_sentry

TEST_SETTINGS_MODULE = "main.test_settings"


def pytest_configure() -> None:
    """
    pytest-django resolves the settings module as --ds, then
    DJANGO_SETTINGS_MODULE, then the pyproject value, so an exported
    DJANGO_SETTINGS_MODULE runs the whole suite on main.settings: no
    environment isolation, no postgres guard, no TEST_DB_NAME. It is the one
    ambient variable main/test_settings.py cannot defend against itself.
    """
    resolved = settings.SETTINGS_MODULE if settings.configured else None
    if resolved != TEST_SETTINGS_MODULE:
        raise pytest.UsageError(
            f"The suite must run under {TEST_SETTINGS_MODULE}, but pytest-django "
            f"resolved {resolved!r} — most likely from an exported "
            "DJANGO_SETTINGS_MODULE, or from running pytest outside webserver/ "
            "so that its pyproject.toml config is not picked up."
        )


@pytest.fixture
def _sentry_capture():
    """Production's Sentry config at full tracing; envelopes stop at the
    transport."""
    envelopes: list[Envelope] = []
    events: list[dict] = []

    class _CaptureTransport(Transport):
        def capture_envelope(self, envelope):
            envelopes.append(envelope)
            if (event := envelope.get_event()) is not None:
                events.append(event)

    sentry_sdk.get_isolation_scope().clear_breadcrumbs()
    init_sentry(
        dsn="https://key@o1.ingest.sentry.io/1",
        traces_sample_rate=1.0,
        transport=_CaptureTransport,
    )
    yield envelopes, events
    # sentry_sdk.init() without a DSN still binds a recording client.
    sentry_sdk.get_global_scope().set_client(None)


@pytest.fixture
def sentry_events(_sentry_capture):
    """Error events as they would leave for Sentry."""
    return _sentry_capture[1]


@pytest.fixture
def sentry_envelopes(_sentry_capture):
    """Everything that would leave for Sentry, spans included once flushed."""
    return _sentry_capture[0]


@pytest.fixture
def sentry_counts(sentry_envelopes):
    """Reads the attributes of each count of a metric, as they would leave for
    Sentry."""

    def read(metric_name: str) -> list[dict]:
        sentry_sdk.flush()
        return [
            {name: value["value"] for name, value in metric["attributes"].items()}
            for envelope in sentry_envelopes
            for item in envelope.items
            if item.type == "trace_metric"
            for metric in item.payload.json["items"]
            if metric["name"] == metric_name
        ]

    return read
