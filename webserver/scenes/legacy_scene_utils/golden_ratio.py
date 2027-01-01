"""The golden ratio, defined in a legacy scene that reads ``\\phi`` undefined.

math3d-react's scope had every mathjs constant, so ``\\phi`` was the golden
ratio unless the scene defined it. math3d-next leaves the name to the scene, so
a scene that reads it undefined gets a variable for it.
"""

import copy
from collections.abc import Collection

from scenes.legacy_scene_utils.definitions import map_math
from scenes.legacy_scene_utils.reserved_names import defined_names, name_of
from scenes.legacy_scene_utils.symbols import depends_on

NAME = "phi"

# Fixed, so every translation gives the same scene. Neither app generates such
# an id: theirs are numbers.
FOLDER_ID = "legacy-constants"
VARIABLE_ID = "legacy-phi"

_ITEMS: list[dict] = [
    {
        "id": FOLDER_ID,
        "type": "FOLDER",
        "properties": {
            "description": "Added constants",
            "isCollapsed": "true",
            "visible": True,
        },
    },
    {
        "id": VARIABLE_ID,
        "type": "VARIABLE",
        "properties": {
            "description": "Golden ratio (was built in)",
            "value": {
                "type": "assignment",
                "lhs": "\\phi",
                "rhs": "\\frac{1+\\sqrt{5}}{2}",
            },
        },
    },
]


def _reads_undefined(items: list[dict]) -> bool:
    """Whether ``items``, a translated scene's, read ``phi`` where neither the
    scene nor a parameter defines it."""
    if NAME in defined_names(items):
        return False
    reads: list[bool] = []

    def look(_key: str, latex: str, params: Collection[str]) -> str:
        hidden = NAME in {name_of(param) for param in params}
        # Not `names_in`, which reads `\phi1`, one name to the parser, as `\phi`.
        reads.append(not hidden and depends_on(latex, NAME))
        return latex

    for item in items:
        map_math(item["properties"], look)
    return any(reads)


def define(
    items: list[dict], item_order: dict[str, list[str]]
) -> tuple[list[dict], dict[str, list[str]]]:
    """A translated scene's ``items`` and ``item_order``, with ``phi`` defined
    in a folder of its own, the last, if the scene reads it undefined."""
    if not _reads_undefined(items):
        return items, item_order
    return [*items, *copy.deepcopy(_ITEMS)], {
        **item_order,
        "main": [*item_order["main"], FOLDER_ID],
        FOLDER_ID: [VARIABLE_ID],
    }
