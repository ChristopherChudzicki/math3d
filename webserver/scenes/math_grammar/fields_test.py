from typing import Annotated, Literal, get_args, get_origin

import pytest
from pydantic import BaseModel

from scenes.math_grammar.fields import math_texts
from scenes.schemas.math_items import _ascii_only, _MathItemUnion

ITEM_MODELS = get_args(get_args(_MathItemUnion)[0])


def _filled(annotation, metadata=()):
    """A value for a schema field: "math" where it is MathText, "text" where it
    is any other string."""
    origin = get_origin(annotation)
    if origin is Annotated:
        annotation, *metadata = get_args(annotation)
        return _filled(annotation, metadata)
    if origin is list:
        return [_filled(*get_args(annotation))] * 2
    if origin is Literal:
        return get_args(annotation)[0]
    if annotation is bool:
        return True
    if annotation is str:
        is_math = any(getattr(m, "func", None) is _ascii_only for m in metadata)
        return "math" if is_math else "text"
    assert issubclass(annotation, BaseModel)
    return {
        name: _filled(field.annotation, field.metadata)
        for name, field in annotation.model_fields.items()
    }


def _count(value) -> int:
    if isinstance(value, dict):
        return sum(map(_count, value.values()))
    if isinstance(value, list):
        return sum(map(_count, value))
    return value == "math"


@pytest.mark.parametrize("model", ITEM_MODELS, ids=lambda m: m.__name__)
def test_it_yields_every_math_text_of_the_schema_and_no_other_text(model):
    properties = _filled(model)["properties"]
    texts = [text for _, text in math_texts(properties)]
    assert texts == ["math"] * _count(properties)


def test_each_text_has_its_path():
    properties = {
        "coords": "a",
        "value": {"type": "assignment", "lhs": "b", "rhs": "c"},
        "domain": {
            "type": "array",
            "items": [{"type": "function", "params": ["d", "e"], "rhs": "f"}],
        },
        "range": {"type": "array", "items": ["g", {"type": "expr", "expr": "h"}]},
    }
    assert dict(math_texts(properties)) == {
        "coords": "a",
        "value.lhs": "b",
        "value.rhs": "c",
        "domain.items.0.params.0": "d",
        "domain.items.0.params.1": "e",
        "domain.items.0.rhs": "f",
        "range.items.0": "g",
        "range.items.1.expr": "h",
    }
