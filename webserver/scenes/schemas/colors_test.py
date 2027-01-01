import json
from pathlib import Path

from scenes.schemas.colors import COLOR_MAPS, is_color

# The frontend's reader is tested against this file too.
CASES = json.loads((Path(__file__).parent / "color_cases.json").read_text())


def test_it_accepts_and_refuses_the_shared_cases():
    assert [text for text in CASES["accepted"] if not is_color(text)] == []
    assert [text for text in CASES["refused"] if is_color(text)] == []


def test_it_has_the_frontends_color_maps():
    assert list(COLOR_MAPS) == CASES["colorMaps"]
