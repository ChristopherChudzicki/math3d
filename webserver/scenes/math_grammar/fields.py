from collections.abc import Iterator

# Keys whose text is not math: plain `str` or `Literal` in the schema.
NOT_MATH = frozenset(
    {
        "type",
        "description",
        "color",
        "label",
        "axis",
        "axes",
        "speedMultiplier",
        "playback",
    }
)


def math_texts(value: object, path: str = "") -> Iterator[tuple[str, str]]:
    """Each math text in a stored item's ``properties``, with its path:
    ``coords``, ``value.lhs``, ``expr.params.0``, ``range.items.1``."""
    if isinstance(value, str):
        yield path, value
        return
    if isinstance(value, dict):
        parts = [(key, part) for key, part in value.items() if key not in NOT_MATH]
    else:
        parts = list(enumerate(value)) if isinstance(value, list) else []
    for key, part in parts:
        yield from math_texts(part, f"{path}.{key}" if path else str(key))
