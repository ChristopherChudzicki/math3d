"""Pydantic models mirroring the *serialized* frontend math-item types.

MODULE-LOAD INVARIANT: do NOT import from scenes.models or touch Django
settings / the app registry here. scenes.validators builds
MATH_ITEM_LIST_ADAPTER from these models at import time, and scenes.models
imports validate_math_items at the top, so this module is constructed while
the scenes models module is still loading. Pure Pydantic construction is safe;
a `from scenes.models import ...` here would raise AppRegistryNotReady.
"""

from enum import Enum
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    RootModel,
    TypeAdapter,
    ValidationInfo,
    model_validator,
)
from pydantic_core import PydanticCustomError

from scenes.math_grammar import check_grammar
from scenes.schemas.colors import Color, ColorOrMap

NON_ASCII_MATH = "non_ascii_math"
MATH_GRAMMAR = "math_grammar"
# How much of a refused text its error carries on each side of the failure.
EXCERPT_REACH = 100


def _ascii_only(text: str) -> str:
    """Refuse non-ASCII math text, naming each offending character once."""
    if text.isascii():
        return text
    chars = dict.fromkeys(c for c in text if not c.isascii())
    listed = ", ".join(f'"{c}"' for c in chars)
    raise PydanticCustomError(
        NON_ASCII_MATH, "Math text must be ASCII; found {listed}", {"listed": listed}
    )


def _in_grammar(text: str, info: ValidationInfo) -> str:
    """Refuse math outside the grammar (ADR 0014), if the validation has a
    context: django-ninja passes one with a request body and a response, and
    ``validate_items`` does. The legacy translator builds items with none, from
    math it has yet to rewrite."""
    if info.context is None:
        return text
    refusal = check_grammar(text)
    if refusal is None:
        return text
    start = max(0, refusal.offset - EXCERPT_REACH)
    raise PydanticCustomError(
        MATH_GRAMMAR,
        "Math text refused at index {offset} ({reason})",
        {
            "reason": refusal.reason,
            "offset": refusal.offset,
            "excerpt": text[start : refusal.offset + EXCERPT_REACH],
        },
    )


# The parser reads `γ` and `\gamma` as different names, and MathLive rewrites
# `γ` as `\gamma` when a field is edited, so math text is stored as ASCII.
# The grammar check comes first: it refuses posted text that is not ASCII too,
# and only its refusals are counted (`math_refusals.py`).
MathText = Annotated[str, AfterValidator(_in_grammar), AfterValidator(_ascii_only)]


class MathItemType(str, Enum):
    Axis = "AXIS"
    BooleanVariable = "BOOLEAN_VARIABLE"
    Camera = "CAMERA"
    ExplicitSurface = "EXPLICIT_SURFACE"
    ExplicitSurfacePolar = "EXPLICIT_SURFACE_POLAR"
    Folder = "FOLDER"
    Grid = "GRID"
    ImplicitSurface = "IMPLICIT_SURFACE"
    Line = "LINE"
    Point = "POINT"
    ParametricCurve = "PARAMETRIC_CURVE"
    ParametricSurface = "PARAMETRIC_SURFACE"
    Variable = "VARIABLE"
    VariableSlider = "VARIABLE_SLIDER"
    Vector = "VECTOR"
    VectorField = "VECTOR_FIELD"


class _Strict(BaseModel):
    """Shared config: reject unknown keys, mirror the JTD no-extra contract."""

    model_config = ConfigDict(extra="forbid")


# --- Value models (mirror ParseableObjs in packages/parser/src/interfaces.ts;
# the optional non-serializable `validate` function field is omitted). ---


# Single-value `Literal` fields emit as JSON-schema `{const: X}`.
# openapi-generator-cli v7.23.0 (typescript-axios) renders that as a usable
# string-literal const-enum, so the bare `Literal` carries the value through to
# the client unaided (the v7.2.0 `WithJsonSchema({enum, type})` workaround that
# papered over the old collapse-to-`string` behavior is no longer needed).


class ExprObj(_Strict):
    type: Literal["expr"]
    expr: MathText


class AssignmentObj(_Strict):
    type: Literal["assignment"]
    lhs: MathText
    rhs: MathText


class FunctionObj(_Strict):
    type: Literal["function"]
    params: list[MathText]
    rhs: MathText


# Concrete array types (NOT a Pydantic Generic — a generic emits mangled
# parametrized $ref names into the OpenAPI/client).
class FunctionArray(_Strict):
    type: Literal["array"]
    items: list[FunctionObj]


class ExprArray(_Strict):
    type: Literal["array"]
    items: list[ExprObj]


class StrArray(_Strict):
    type: Literal["array"]
    items: list[MathText]


# --- *Properties models (one per type; mirror each frontend interface). ---


class AxisProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    label: str
    labelVisible: MathText
    min: MathText
    max: MathText
    axis: Literal["x", "y", "z"]
    scale: MathText
    ticksVisible: MathText
    size: MathText
    width: MathText
    start: MathText
    end: MathText
    divisions: MathText


class BooleanVariableProperties(_Strict):
    value: AssignmentObj
    description: str


class CameraProperties(_Strict):
    description: str
    isOrthographic: MathText
    isPanEnabled: MathText
    isZoomEnabled: MathText
    isRotateEnabled: MathText
    position: MathText
    target: MathText
    updateOnDrag: MathText
    useRelative: MathText


class ExplicitSurfaceProperties(_Strict):
    description: str
    color: ColorOrMap
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    shaded: MathText
    expr: FunctionObj
    domain: FunctionArray
    colorExpr: FunctionObj
    gridOpacity: MathText
    gridWidth: MathText
    samples1: MathText
    samples2: MathText
    grid1: MathText
    grid2: MathText


class ExplicitSurfacePolarProperties(_Strict):
    # Structurally identical to ExplicitSurfaceProperties today; kept as its own
    # model (1:1 file-mirror invariant) so a future divergence in either is caught
    # by the assignability check. Do NOT alias to ExplicitSurfaceProperties.
    description: str
    color: ColorOrMap
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    shaded: MathText
    expr: FunctionObj
    domain: FunctionArray
    colorExpr: FunctionObj
    gridOpacity: MathText
    gridWidth: MathText
    samples1: MathText
    samples2: MathText
    grid1: MathText
    grid2: MathText


class FolderProperties(_Strict):
    description: str
    isCollapsed: MathText
    visible: bool

    @model_validator(mode="before")
    @classmethod
    def _visible_when_missing(cls, data: Any) -> Any:
        """A folder without `visible` is shown: some stored scenes lack it, and a
        client may omit it. Not a field default, which would make `visible`
        optional in the generated client."""
        return {"visible": True, **data} if isinstance(data, dict) else data


class GridProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    width: MathText
    divisions: MathText
    snap: MathText
    axes: Literal["xy", "yz", "zx"]


class ImplicitSurfaceProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    shaded: MathText
    domain: ExprArray
    lhs: FunctionObj
    rhs: FunctionObj
    samples: MathText


class LineProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    label: str
    labelVisible: MathText
    size: MathText
    width: MathText
    start: MathText
    end: MathText
    coords: MathText


class ParametricCurveProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    size: MathText
    width: MathText
    start: MathText
    end: MathText
    expr: FunctionObj
    domain: ExprArray
    samples1: MathText


class ParametricSurfaceProperties(_Strict):
    description: str
    color: ColorOrMap
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    shaded: MathText
    expr: FunctionObj
    domain: FunctionArray
    colorExpr: FunctionObj
    gridOpacity: MathText
    gridWidth: MathText
    samples1: MathText
    samples2: MathText
    grid1: MathText
    grid2: MathText


class PointProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    label: str
    labelVisible: MathText
    coords: MathText
    size: MathText


class VariableProperties(_Strict):
    value: AssignmentObj
    description: str


class VariableSliderProperties(_Strict):
    value: AssignmentObj
    fps: MathText
    range: StrArray  # bare strings, not ExprObj.
    duration: MathText
    description: str
    isAnimating: MathText
    speedMultiplier: str


class VectorProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    label: str
    labelVisible: MathText
    size: MathText
    width: MathText
    start: MathText
    end: MathText
    components: MathText
    tail: MathText


class VectorFieldProperties(_Strict):
    description: str
    color: Color
    visible: bool
    calculatedVisibility: MathText
    useCalculatedVisibility: bool
    opacity: MathText
    zIndex: MathText
    zBias: MathText
    size: MathText
    width: MathText
    start: MathText
    end: MathText
    domain: ExprArray
    expr: FunctionObj
    samples1: MathText
    samples2: MathText
    samples3: MathText
    scale: MathText


# --- Item models (one per type: {id, type discriminant, properties}). ---


class AxisItem(_Strict):
    id: str
    type: Literal["AXIS"]
    properties: AxisProperties


class BooleanVariableItem(_Strict):
    id: str
    type: Literal["BOOLEAN_VARIABLE"]
    properties: BooleanVariableProperties


class CameraItem(_Strict):
    id: str
    type: Literal["CAMERA"]
    properties: CameraProperties


class ExplicitSurfaceItem(_Strict):
    id: str
    type: Literal["EXPLICIT_SURFACE"]
    properties: ExplicitSurfaceProperties


class ExplicitSurfacePolarItem(_Strict):
    id: str
    type: Literal["EXPLICIT_SURFACE_POLAR"]
    properties: ExplicitSurfacePolarProperties


class FolderItem(_Strict):
    id: str
    type: Literal["FOLDER"]
    properties: FolderProperties


class GridItem(_Strict):
    id: str
    type: Literal["GRID"]
    properties: GridProperties


class ImplicitSurfaceItem(_Strict):
    id: str
    type: Literal["IMPLICIT_SURFACE"]
    properties: ImplicitSurfaceProperties


class LineItem(_Strict):
    id: str
    type: Literal["LINE"]
    properties: LineProperties


class ParametricCurveItem(_Strict):
    id: str
    type: Literal["PARAMETRIC_CURVE"]
    properties: ParametricCurveProperties


class ParametricSurfaceItem(_Strict):
    id: str
    type: Literal["PARAMETRIC_SURFACE"]
    properties: ParametricSurfaceProperties


class PointItem(_Strict):
    id: str
    type: Literal["POINT"]
    properties: PointProperties


class VariableItem(_Strict):
    id: str
    type: Literal["VARIABLE"]
    properties: VariableProperties


class VariableSliderItem(_Strict):
    id: str
    type: Literal["VARIABLE_SLIDER"]
    properties: VariableSliderProperties


class VectorItem(_Strict):
    id: str
    type: Literal["VECTOR"]
    properties: VectorProperties


class VectorFieldItem(_Strict):
    id: str
    type: Literal["VECTOR_FIELD"]
    properties: VectorFieldProperties


_MathItemUnion = Annotated[
    AxisItem
    | BooleanVariableItem
    | CameraItem
    | ExplicitSurfaceItem
    | ExplicitSurfacePolarItem
    | FolderItem
    | GridItem
    | ImplicitSurfaceItem
    | LineItem
    | ParametricCurveItem
    | ParametricSurfaceItem
    | PointItem
    | VariableItem
    | VariableSliderItem
    | VectorItem
    | VectorFieldItem,
    Field(discriminator="type"),
]


# Names the discriminated union as a single OpenAPI component (`MathItem`).
# Without this wrapper the union is inlined under the first schema that
# references it, so openapi-generator-cli names it `SceneCreateSchemaItemsInner`
# and reuses that misleading name for the GET/PATCH item type too. The RootModel
# gives it a stable `#/components/schemas/MathItem` component, which the client
# emits as `export type MathItem = ...` and references from every scene schema's
# `items` array.
# NB: this is a `#` comment, not a docstring — a docstring becomes the schema
# `description` and would propagate this backend-only rationale into the
# generated client's JSDoc.
class MathItem(RootModel[_MathItemUnion]):
    root: _MathItemUnion


# Built from the raw union, NOT the RootModel: `list[_MathItemUnion]` validates
# to the concrete *Item models the handlers dump via `model_dump(mode="json")`;
# `list[MathItem]` would wrap each element in a RootModel instance instead.
# No bare `: TypeAdapter` annotation — it trips mypy's var-annotated; the
# inferred type is correct.
MATH_ITEM_LIST_ADAPTER = TypeAdapter(list[_MathItemUnion])


# Public alias of the raw discriminated union, for use as an annotation by code
# outside this module (e.g. the legacy translator's `translate_item` return
# type). Distinct from `MathItem` (the RootModel): the translator returns
# concrete *Item instances, which are not RootModel instances, so `MathItem`
# cannot annotate that return.
MathItemUnion = _MathItemUnion


def validate_items(items: object) -> None:
    """Raise pydantic's error if ``items`` can't be stored: a wrong shape, or
    math outside the grammar."""
    MATH_ITEM_LIST_ADAPTER.validate_python(items, context={})
