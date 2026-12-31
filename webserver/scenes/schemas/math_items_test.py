from typing import Annotated, Literal, get_args, get_origin

import pytest
from pydantic import BaseModel, ValidationError

from scenes.schemas.colors import COLOR_MAP_TYPES, Color, ColorOrMap
from scenes.schemas.math_items import (
    MATH_ITEM_LIST_ADAPTER,
    NON_ASCII_MATH,
    MathItemType,
    _ascii_only,
    _MathItemUnion,
)


def _variant_classes():
    # _MathItemUnion == Annotated[Union[...], FieldInfo]; first get_args peels
    # the Annotated, second peels the Union into its member classes. (The public
    # `MathItem` is now a RootModel wrapping this union, so we introspect the
    # raw union directly.)
    return get_args(get_args(_MathItemUnion)[0])


def test_union_covers_every_math_item_type():
    discriminators = {
        get_args(cls.model_fields["type"].annotation)[0] for cls in _variant_classes()
    }
    assert discriminators == {m.value for m in MathItemType}
    assert len(_variant_classes()) == 16


def test_adapter_accepts_a_valid_folder():
    items = [
        {
            "id": "f1",
            "type": "FOLDER",
            "properties": {"description": "A Folder", "isCollapsed": "false"},
        }
    ]
    assert MATH_ITEM_LIST_ADAPTER.validate_python(items)[0].type == "FOLDER"


def test_adapter_rejects_extra_property():
    items = [
        {
            "id": "f1",
            "type": "FOLDER",
            "properties": {
                "description": "A Folder",
                "isCollapsed": "false",
                "surprise": "x",
            },
        }
    ]
    with pytest.raises(ValidationError):
        MATH_ITEM_LIST_ADAPTER.validate_python(items)


def test_adapter_rejects_missing_required_property():
    items = [{"id": "f1", "type": "FOLDER", "properties": {"description": "A Folder"}}]
    with pytest.raises(ValidationError):
        MATH_ITEM_LIST_ADAPTER.validate_python(items)


def _slider(**given):
    properties = {
        "description": "Slider",
        "value": {"type": "assignment", "lhs": "T", "rhs": "0"},
        "fps": "60",
        "range": {"type": "array", "items": ["-5", "5"]},
        "duration": "4",
        "isAnimating": "false",
        "speedMultiplier": "1",
        **given,
    }
    return [{"id": "s1", "type": "VARIABLE_SLIDER", "properties": properties}]


@pytest.mark.parametrize(
    "given, stored", [({}, "loop"), ({"playback": "once"}, "once")]
)
def test_slider_without_playback_loops(given, stored):
    [slider] = MATH_ITEM_LIST_ADAPTER.validate_python(_slider(**given))
    assert slider.properties.model_dump()["playback"] == stored


def test_slider_rejects_an_unknown_playback():
    with pytest.raises(ValidationError):
        MATH_ITEM_LIST_ADAPTER.validate_python(_slider(playback="reverse"))


TEXT_FIELDS = {"id", "description", "label", "color", "speedMultiplier"}


def _unwrap(annotation, metadata):
    """Strip `list[...]` and `Annotated[...]`, keeping the validators."""
    if get_origin(annotation) is list:
        (annotation,) = get_args(annotation)
        metadata = []
    if get_origin(annotation) is Annotated:
        annotation, *metadata = get_args(annotation)
    return annotation, metadata


def _string_fields(model):
    """Yield (model, field, kind) for every string field reachable from
    `model`: kind is "math" (MathText), "text" (any other str) or "unclassified"."""
    for name, info in model.model_fields.items():
        annotation, metadata = _unwrap(info.annotation, info.metadata)
        if isinstance(annotation, type) and issubclass(annotation, BaseModel):
            yield from _string_fields(annotation)
        elif annotation is str:
            is_math = any(getattr(m, "func", None) is _ascii_only for m in metadata)
            yield model, name, "math" if is_math else "text"
        elif annotation is not bool and get_origin(annotation) is not Literal:
            yield model, name, "unclassified"


def test_every_string_field_is_math_text_except_the_text_fields():
    fields = [f for cls in _variant_classes() for f in _string_fields(cls)]
    unclassified = [f for f in fields if f[2] == "unclassified"]
    assert unclassified == []
    text = {name for _, name, kind in fields if kind == "text"}
    math = {name for _, name, kind in fields if kind == "math"}
    assert text == TEXT_FIELDS
    assert math.isdisjoint(TEXT_FIELDS)


def test_exactly_the_types_with_a_color_expression_take_color_maps():
    _, checks_color, *_ = get_args(Color)
    _, checks_color_or_map, *_ = get_args(ColorOrMap)
    takes_maps = set()
    for cls in _variant_classes():
        fields = cls.model_fields["properties"].annotation.model_fields
        if "color" not in fields:
            continue
        (item_type,) = get_args(cls.model_fields["type"].annotation)
        if "colorExpr" in fields:
            takes_maps.add(item_type)
        expected = checks_color_or_map if "colorExpr" in fields else checks_color
        assert expected in fields["color"].metadata, item_type
    assert takes_maps == set(COLOR_MAP_TYPES)


def test_math_text_rejects_non_ascii_naming_each_character_once():
    items = [
        {
            "id": "f1",
            "type": "FOLDER",
            "properties": {"description": "Ångström", "isCollapsed": "γ+θ+γ"},
        }
    ]
    with pytest.raises(ValidationError) as exc_info:
        MATH_ITEM_LIST_ADAPTER.validate_python(items)
    (error,) = exc_info.value.errors()
    assert error["type"] == NON_ASCII_MATH
    assert error["loc"][-1] == "isCollapsed"
    assert error["msg"] == 'Math text must be ASCII; found "γ", "θ"'


def test_adapter_rejects_unknown_type():
    items = [{"id": "x", "type": "NOPE", "properties": {}}]
    with pytest.raises(ValidationError):
        MATH_ITEM_LIST_ADAPTER.validate_python(items)
