import dataclasses
import math
import re
from collections.abc import Callable
from copy import deepcopy
from fractions import Fraction
from typing import Any, Literal, cast

import scenes.legacy_scene_utils.legacy_data as old
from scenes.legacy_scene_utils import (
    brackets,
    definitions,
    exponents,
    log10,
    mathjs3,
    operators,
    parens,
    pdiff,
    primes,
    scripts,
    subscripts,
)
from scenes.legacy_scene_utils.color_expr import SurfaceKind, translate_color_expr
from scenes.legacy_scene_utils.issue_log import IssueLog
from scenes.legacy_scene_utils.latex_tokens import NAME
from scenes.legacy_scene_utils.symbols import depends_on
from scenes.schemas.math_items import (
    AssignmentObj,
    AxisItem,
    AxisProperties,
    BooleanVariableItem,
    BooleanVariableProperties,
    CameraItem,
    CameraProperties,
    ExplicitSurfaceItem,
    ExplicitSurfacePolarItem,
    ExplicitSurfacePolarProperties,
    ExplicitSurfaceProperties,
    ExprArray,
    ExprObj,
    FolderItem,
    FolderProperties,
    FunctionArray,
    FunctionObj,
    GridItem,
    GridProperties,
    ImplicitSurfaceItem,
    ImplicitSurfaceProperties,
    LineItem,
    LineProperties,
    MathItemUnion,
    ParametricCurveItem,
    ParametricCurveProperties,
    ParametricSurfaceItem,
    ParametricSurfaceProperties,
    PointItem,
    PointProperties,
    StrArray,
    VariableItem,
    VariableProperties,
    VariableSliderItem,
    VariableSliderProperties,
    VectorFieldItem,
    VectorFieldProperties,
    VectorItem,
    VectorProperties,
)


def stringify(obj: bool):
    if obj:
        return "true"
    else:
        return "false"


def split_top_level(arr: str) -> list[str] | None:
    """Split a literal ``[a, b]`` or ``\\left[a, b\\right]`` on the commas that
    aren't nested in brackets, or None if it isn't a literal array."""
    text = re.sub(r"^\\left\[|\\right\]$", lambda m: m[0][-1], arr.strip())
    if not (text.startswith("[") and text.endswith("]")):
        return None
    parts, depth, start = [], 0, 1
    for i, char in enumerate(text[1:-1], start=1):
        if char in "([{":
            depth += 1
        elif char in ")]}":
            depth -= 1
            if depth < 0:
                return None
        elif char == "," and depth == 0:
            parts.append(text[start:i])
            start = i + 1
    if depth != 0:
        return None
    parts.append(text[start:-1])
    return parts


def balanced(text: str) -> bool:
    depth = 0
    for char in text:
        depth += (char in "([{") - (char in ")]}")
        if depth < 0:
            return False
    return depth == 0


# Text made only of whitespace, including LaTeX spacing commands, is blank.
_BLANK = re.compile(r"(?:\s|\\ |\\,|\\;|\\:|\\!|\\quad|\\qquad|~)*")


def blank_to_empty(text: str) -> str:
    return "" if _BLANK.fullmatch(text) else text


_MOD_ONE = re.compile(
    r"(?:\\operatorname\{mod\}|mod)\s*(?:\\left)?\("
    r"(.*),(?:\\ |\s)*1(?:\\ |\s)*(?:\\right)?\)",
    re.DOTALL,
)


def wrapped_at_one(body: str) -> str:
    """``body`` inside ``mod(…, 1)``, unless it is blank or already one such
    call."""
    call = _MOD_ONE.fullmatch(body.strip())
    if not blank_to_empty(body) or (call and balanced(call[1])):
        return body
    return rf"\operatorname{{mod}}\left({body}, 1\right)"


def divide(numerator: float, denominator: float | str) -> float | str:
    """``numerator / denominator``, as LaTeX when the denominator is."""
    if numerator == 0:
        return 0.0
    if isinstance(denominator, str):
        return f"\\frac{{{numerator}}}{{{denominator}}}"
    return numerator / denominator


# The largest value math3d-next accepts in each samples field, by item kind
# (packages/mathitem-configs/src/shared.ts `MAX_SAMPLES`).
MAX_SAMPLES = {
    "curve": 16384,
    "surface": 1024,
    "implicit_surface": 192,
    "vector_field": 128,
}

_LITERAL_COUNT = re.compile(r"(?:\s|\\ )*(\d+(?:\.\d*)?)(?:\s|\\ )*")


def capped_samples(count: str, cap: int) -> str:
    """A literal count above ``cap`` becomes ``cap`` (owner decision,
    2026-11-21), so the field shows no error; an expression is kept, and
    math3d-next draws an over-cap value at the cap beside its error."""
    match = _LITERAL_COUNT.fullmatch(count)
    # float, as JS parses it; Fraction refuses strings over 4300 digits.
    if match and float(match[1]) > cap:
        return str(cap)
    return count


_PLAIN_NUMBER = re.compile(r"(?:\s|\\ )*[-+]?(?:\d+\.?\d*|\.\d+)(?:\s|\\ )*")


def first_three_coords(coords: str) -> str:
    """math3d-react draws ``[1,2,3,4,5]`` as the point (1,2,3) (owner decision,
    2026-12-28), but 6 numbers as two points. The extras must be plain numbers,
    and the text must have no ``;``: ``[A,B,C,D]`` and ``[1,2,3;4,5,6]`` can be
    lists of points, which math3d-next draws."""
    parts = split_top_level(coords)
    if parts is None or len(parts) not in (4, 5) or ";" in coords:
        return coords
    if not all(_PLAIN_NUMBER.fullmatch(extra) for extra in parts[3:]):
        return coords
    return f"\\left[{','.join(parts[:3])}\\right]"


def unwrapped_line(coords: str) -> str:
    """``[[p,q]]`` as ``[p,q]``, the line math3d-react draws; math3d-next rejects
    the extra bracket. ``[[a,b,c]]`` is kept, as it can be a list of one point."""
    outer = split_top_level(coords)
    if outer is None or len(outer) != 1:
        return coords
    inner = split_top_level(outer[0])
    return coords if inner is None or len(inner) == 3 else outer[0].strip()


def vector_text(components: list[float | str]) -> str:
    if all(isinstance(c, float) for c in components):
        return str(components)
    return "\\left[" + ",".join(str(c) for c in components) + "\\right]"


# math3d-react's initialState items (react:store/initialState.js). A saved
# built-in item is only its diff against these; migrate_scene merges the two.
INITIAL_ITEMS: dict[str, dict[str, Any]] = {
    "camera": {"type": "CAMERA"},
    "axis-x": {"type": "AXIS", "axis": "x", "label": "x"},
    "axis-y": {"type": "AXIS", "axis": "y", "label": "y"},
    "axis-z": {"type": "AXIS", "axis": "z", "label": "z", "scale": "1/2"},
    "grid-xy": {"type": "GRID", "axes": "xy"},
    "grid-yz": {"type": "GRID", "axes": "yz", "visible": False},
    "grid-zx": {"type": "GRID", "axes": "zx", "visible": False},
}


class ItemMigrator:
    def __init__(
        self,
        log: IssueLog | None = None,
        x_scale: float | str = 1.0,
        y_scale: float | str = 1.0,
        z_scale: float | str = 0.5,
    ):
        if log is None:
            log = IssueLog()
        self.log = log
        self.item_type = ""
        self.item_id = ""
        self.x_scale = x_scale
        self.y_scale = y_scale
        self.z_scale = z_scale

    def legacy(self, cls, props: dict):
        """Build the legacy dataclass, ignoring (and logging) keys it doesn't
        define. math3d-react's renderers ignore such keys too."""
        fields = {f.name for f in dataclasses.fields(cls)}
        unknown = sorted(set(props) - fields)
        if unknown:
            self.log.ignored_properties(
                f"Ignored unknown {self.item_type} properties: {', '.join(unknown)}"
            )
        return cls(**{k: v for k, v in props.items() if k in fields})

    # Legacy properties that are plain text. `name` isn't: the parser reads it.
    PLAIN_TEXT = frozenset({"description", "color", "label", "axis", "axes"})
    # Legacy properties mathjs3, pdiff and operators skip: plain text, and `name`.
    NOT_MATH = PLAIN_TEXT | {"name"}

    def rewrite_math(
        self, props: dict, rewrite: Callable[[str], tuple[str, list[str]]], kept: str
    ) -> dict:
        """``props`` with ``rewrite`` applied to math, warning ``kept`` (a
        template taking ``key`` and ``expr``) for each expression it keeps."""
        rewritten = {}
        for key, value in props.items():
            if isinstance(value, str) and key not in self.NOT_MATH:
                value, kept_exprs = rewrite(value)
                for expr in kept_exprs:
                    self.log.warning(kept.format(key=key, expr=expr))
            rewritten[key] = value
        return rewritten

    def rewrite_mathquill(self, props: dict) -> dict:
        return {
            key: subscripts.rewrite_mathquill(value)
            if isinstance(value, str) and key not in self.PLAIN_TEXT
            else value
            for key, value in props.items()
        }

    def rewrite_pdiff(self, props: dict) -> dict:
        return self.rewrite_math(
            props,
            pdiff.rewrite,
            "Kept pdiff in {key}, which math3d-next can't express: {expr}",
        )

    def rewrite_mathjs3(self, props: dict) -> dict:
        """``props`` with the forms mathjs 3 read differently rewritten."""
        return {
            key: log10.rewrite(exponents.rewrite(mathjs3.rewrite(value)))
            if isinstance(value, str) and key not in self.NOT_MATH
            else value
            for key, value in props.items()
        }

    def rewrite_operators(self, props: dict) -> dict:
        return self.rewrite_math(
            props,
            operators.rewrite,
            "Kept | or \\& in {key}, with no clear dot or cross reading: {expr}",
        )

    def split_assignment(self, expr: str) -> tuple[str, str]:
        """``expr`` split at its first ``=``. A definition in the right side,
        as in ``_f(x,y)=z=3-x``, is removed in ``translate_item``."""
        lhs, equals, rhs = expr.partition("=")
        if not equals:
            self.log.error(f"Expected an assignment. Value: {expr}")
        return lhs, rhs

    def assignment(self, expr: str) -> AssignmentObj:
        lhs, rhs = self.split_assignment(expr)
        return AssignmentObj(
            type="assignment",
            lhs=lhs,
            rhs=rhs,
        )

    def item_function(self, expr: str) -> FunctionObj:
        lhs, rhs = self.split_assignment(expr)
        matches = re.search(r"([^(\n]*)\(([^)\n]*)\)", lhs)
        if matches is None:
            raise ValueError(f"Expected lhs to have form 'f(...)'. Value: {lhs}")
        params = matches[2].split(",")
        return FunctionObj(
            type="function",
            params=params,
            rhs=rhs,
        )

    def color_expr(
        self, x, kind: SurfaceKind, surface_params: list[str]
    ) -> FunctionObj:
        """math3d-react's Rainbow is a hue, so it wraps at 1; math3d-next's
        does not."""
        translated = translate_color_expr(
            self.item_function(x.colorExpr), kind, surface_params
        )
        if x.color == "rainbow":
            translated.rhs = wrapped_at_one(translated.rhs)
        return translated

    def domain_array(self, exprs: list[str]) -> FunctionArray:
        items = [self.item_function(expr) for expr in exprs]
        return FunctionArray(type="array", items=items)

    @staticmethod
    def sampling(x, domain: FunctionArray) -> dict:
        """A surface's samples and grid lines. math3d-react samples u with
        uSamples/gridU whichever range is a function; math3d-next evaluates
        the 2nd parameter first when the 1st one's range depends on it
        (validators/src/domainFuncs.ts), giving it samples1/grid1."""
        first = domain.items[0]
        swap = any(depends_on(first.rhs, param) for param in first.params)
        u_samples = capped_samples(x.uSamples, MAX_SAMPLES["surface"])
        v_samples = capped_samples(x.vSamples, MAX_SAMPLES["surface"])
        return {
            "samples1": v_samples if swap else u_samples,
            "samples2": u_samples if swap else v_samples,
            "grid1": x.gridV if swap else x.gridU,
            "grid2": x.gridU if swap else x.gridV,
        }

    # math3d-next's speeds (sliderMath.ts speedOptions).
    SPEEDS = {
        1 / 16: "1/16",
        1 / 8: "1/8",
        1 / 4: "1/4",
        1 / 2: "1/2",
        3 / 4: "3/4",
        1: "1",
        2: "2",
        4: "4",
        8: "8",
    }

    def slider_timing(self, speed: float) -> tuple[str, str]:
        """A legacy speed's (speedMultiplier, duration). math3d-react sweeps a
        slider's range in 4/speed seconds (AnimationControls.js), so a speed
        without an equal option plays at 1x over that duration."""
        if speed in self.SPEEDS:
            return self.SPEEDS[speed], "4"
        if not isinstance(speed, int | float) or not math.isfinite(speed) or speed <= 0:
            self.log.error(f"Unexpected speedMultiplier: {speed}")
            return "1", "4"
        duration = Fraction(4) / Fraction(speed)
        return "1", f"\\frac{{{duration.numerator}}}{{{duration.denominator}}}"

    def vector_field_samples(self, arr: str) -> tuple[str, str, str]:
        parts = split_top_level(arr)
        if parts is not None and len(parts) == 3:
            first, second, third = (p.replace("\\ ", " ").strip() for p in parts)
            return first, second, third
        # A number isn't one sample count per direction; indexing it fails.
        is_number = _PLAIN_NUMBER.fullmatch(arr)
        if (
            parts is not None
            or is_number
            or not blank_to_empty(arr)
            or not balanced(arr)
        ):
            self.log.error(f"Invalid vector field samples: {arr}")
            return "10", "10", "5"
        # Any other expression, e.g. a variable, is indexed per direction.
        name = arr.strip()
        if not NAME.fullmatch(name):
            name = f"\\left({name}\\right)"
        first, second, third = (f"{name}\\left[{i}\\right]" for i in (1, 2, 3))
        return first, second, third

    @staticmethod
    def flatten_zero_samples(count: str, range_: str) -> tuple[str, str]:
        """Translate a 0 count to 1 over `[a, a]`, `a` being the range's first
        bound. math3d-react draws a 0 count as one layer at `a`; math3d-next
        centers a lone sample, so the flat range keeps it there."""
        parts = split_top_level(range_)
        if count != "0" or parts is None or len(parts) != 2:
            return count, range_
        first = parts[0].replace("\\ ", " ").strip()
        return "1", f"\\left[{first},{first}\\right]"

    @staticmethod
    def z_index(x) -> str:
        """A blank zIndex becomes "0", MathBox's default, so saved scenes say
        it explicitly (owner decision, 2026-10-24)."""
        return blank_to_empty(x.zIndex or "") or "0"

    def visibility(self, x) -> dict:
        """With calculated visibility on and a blank expression (LaTeX spacing
        included), a fresh load of math3d-react ignores ``visible`` and draws
        the item, except the yz and zx grids, which start hidden
        (react:components/MathBox/MathBoxComponents.js:216-228; owner decision,
        2026-11-15). The translation does the same and turns calculated
        visibility off."""
        calc = blank_to_empty(x.calculatedVisibility or "")
        if x.useCalculatedVisibility and not calc:
            visible = INITIAL_ITEMS.get(self.item_id, {}).get("visible", True)
        else:
            visible = x.visible
        return {
            "visible": visible,
            "calculatedVisibility": calc,
            "useCalculatedVisibility": bool(calc and x.useCalculatedVisibility),
        }

    def translate_axis(self, props) -> AxisProperties:
        x = self.legacy(old.AxisProperties, props)
        return AxisProperties(
            color=x.color,
            **self.visibility(x),
            opacity=x.opacity,
            zIndex=self.z_index(x),
            zBias=x.zBias,
            zOrder="",
            label=x.label,
            labelVisible=stringify(x.labelVisible),
            min=x.min,
            max=x.max,
            # cast narrows the legacy str for mypy; Pydantic validates the
            # Literal at runtime when AxisProperties is constructed.
            axis=cast(Literal["x", "y", "z"], x.axis),
            scale=x.scale,
            ticksVisible=stringify(x.ticksVisible),
            size=x.size,
            width=x.width,
            end="true",
            start="false",
            divisions="10",
            description=x.description,
        )

    def translate_boolean_variable(self, props) -> BooleanVariableProperties:
        x = self.legacy(old.BooleanVariable, props)
        return BooleanVariableProperties(
            description=x.description,
            value=AssignmentObj(
                lhs=x.name,
                rhs=stringify(x.value),
                type="assignment",
            ),
        )

    def translate_camera(self, props) -> CameraProperties:
        x = self.legacy(old.CameraProperties, props)

        position_in = [
            # Some legacy data has relativePosition as [null, null, null]
            default if value is None else value
            for value, default in zip(x.relativePosition, [0.5, -2, 0.5], strict=False)
        ]
        look_at = [
            default if value is None else value
            for value, default in zip(x.relativeLookAt, [0, 0, 0], strict=False)
        ]
        if x.isOrthographic:
            # math3d-react fakes orthographic with a 50x dolly zoom and saves the
            # dollied position (Camera.dollyZoom in MathBoxComponents.js);
            # math3d-next stores the un-dollied one (viewport/Camera.tsx).
            position_in = [
                t + (p - t) / 50 for p, t in zip(position_in, look_at, strict=True)
            ]
        scales = [self.x_scale, self.y_scale, self.z_scale]
        position = vector_text(
            [divide(p, k) for p, k in zip(position_in, scales, strict=True)]
        )
        target = vector_text(
            [divide(t, k) for t, k in zip(look_at, scales, strict=True)]
        )
        if x.useComputed:
            position = x.computedPosition
            target = x.computedLookAt
        return CameraProperties(
            description=x.description,
            useRelative=stringify(not x.useComputed),
            position=position,
            target=target,
            isOrthographic=stringify(x.isOrthographic),
            isPanEnabled=stringify(x.isPanEnabled),
            isZoomEnabled=stringify(x.isZoomEnabled),
            isRotateEnabled=stringify(x.isRotateEnabled),
            # math3d-next writes the camera's numbers back after a drag moves it,
            # which would overwrite a computed camera's expressions.
            updateOnDrag=stringify(not x.useComputed),
        )

    def translate_explicit_surface(self, props) -> ExplicitSurfaceProperties:
        x = self.legacy(old.ExplicitSurfaceProperties, props)
        expr = self.item_function(x.expr)
        rangeU = x.rangeU if "=" in x.rangeU else f"_f(y)={x.rangeU}"
        rangeV = x.rangeV if "=" in x.rangeV else f"_f(x)={x.rangeV}"
        domain = self.domain_array([rangeU, rangeV])
        return ExplicitSurfaceProperties(
            color=x.color,
            colorExpr=self.color_expr(x, "explicit", expr.params),
            description=x.description,
            domain=domain,
            expr=expr,
            **self.sampling(x, domain),
            gridOpacity=x.gridOpacity,
            gridWidth=x.gridWidth,
            opacity=x.opacity,
            shaded=stringify(x.shaded),
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_explicit_surface_polar(self, props) -> ExplicitSurfacePolarProperties:
        x = self.legacy(old.ExplicitSurfacePolarProperties, props)
        expr = self.item_function(x.expr)
        rangeU = x.rangeU if "=" in x.rangeU else f"_f(\\theta)={x.rangeU}"
        rangeV = x.rangeV if "=" in x.rangeV else f"_f(r)={x.rangeV}"
        domain = self.domain_array([rangeU, rangeV])
        return ExplicitSurfacePolarProperties(
            color=x.color,
            colorExpr=self.color_expr(x, "polar", expr.params),
            description=x.description,
            domain=domain,
            expr=expr,
            **self.sampling(x, domain),
            gridOpacity=x.gridOpacity,
            gridWidth=x.gridWidth,
            opacity=x.opacity,
            shaded=stringify(x.shaded),
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_grid(self, props) -> GridProperties:
        x = self.legacy(old.GridProperties, props)
        return GridProperties(
            color=x.color,
            description=x.description,
            opacity=x.opacity,
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
            divisions=x.divisions,
            width=x.width,
            snap=stringify(x.snap),
            # cast narrows the legacy str for mypy; Pydantic validates the
            # Literal at runtime when GridProperties is constructed.
            axes=cast(Literal["xy", "yz", "zx"], x.axes),
        )

    def translate_folder(self, props) -> FolderProperties:
        x = self.legacy(old.FolderProperties, props)
        return FolderProperties(
            description=x.description, isCollapsed=stringify(x.isCollapsed)
        )

    def translate_implicit_surface(self, props) -> ImplicitSurfaceProperties:
        x = self.legacy(old.ImplicitSurfaceProperties, props)
        return ImplicitSurfaceProperties(
            color=x.color,
            description=x.description,
            domain=ExprArray(
                type="array",
                items=[
                    ExprObj(
                        type="expr",
                        expr=x.rangeX,
                    ),
                    ExprObj(
                        type="expr",
                        expr=x.rangeY,
                    ),
                    ExprObj(
                        type="expr",
                        expr=x.rangeZ,
                    ),
                ],
            ),
            lhs=self.item_function(x.lhs),
            rhs=self.item_function(x.rhs),
            opacity=x.opacity,
            samples=capped_samples(x.samples, MAX_SAMPLES["implicit_surface"]),
            shaded=stringify(x.shaded),
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_line(self, props) -> LineProperties:
        x = self.legacy(old.LineProperties, props)
        return LineProperties(
            color=x.color,
            coords=unwrapped_line(x.coords),
            description=x.description,
            end=stringify(x.end),
            label=x.label,
            labelVisible=stringify(x.labelVisible),
            opacity=x.opacity,
            size=x.size,
            start=stringify(x.start),
            **self.visibility(x),
            width=x.width,
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_parametric_curve(self, props) -> ParametricCurveProperties:
        x = self.legacy(old.ParametricCurveProperties, props)
        return ParametricCurveProperties(
            color=x.color,
            description=x.description,
            domain=ExprArray(
                type="array",
                items=[
                    ExprObj(
                        type="expr",
                        expr=x.range,
                    ),
                ],
            ),
            end=stringify(x.end),
            expr=self.item_function(x.expr),
            opacity=x.opacity,
            samples1=capped_samples(x.samples, MAX_SAMPLES["curve"]),
            start=stringify(x.start),
            size=x.size,
            **self.visibility(x),
            width=x.width,
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_parametric_surface(self, props) -> ParametricSurfaceProperties:
        x = self.legacy(old.ParametricSurfaceProperties, props)
        expr = self.item_function(x.expr)
        rangeU = x.rangeU if "=" in x.rangeU else f"_f(v)={x.rangeU}"
        rangeV = x.rangeV if "=" in x.rangeV else f"_f(u)={x.rangeV}"
        domain = self.domain_array([rangeU, rangeV])
        return ParametricSurfaceProperties(
            color=x.color,
            colorExpr=self.color_expr(x, "parametric", expr.params),
            description=x.description,
            domain=domain,
            expr=expr,
            **self.sampling(x, domain),
            gridOpacity=x.gridOpacity,
            gridWidth=x.gridWidth,
            opacity=x.opacity,
            shaded=stringify(x.shaded),
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_point(self, props) -> PointProperties:
        x = self.legacy(old.PointProperties, props)
        coords = first_three_coords(x.coords)
        if coords != x.coords:
            self.log.warning(f"Removed coordinates past the third: {x.coords}")
        return PointProperties(
            color=x.color,
            coords=coords,
            description=x.description,
            label=x.label,
            labelVisible=stringify(x.labelVisible),
            opacity=x.opacity,
            size=x.size,
            **self.visibility(x),
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_variable(self, props) -> VariableProperties:
        x = self.legacy(old.VariableProperties, props)
        return VariableProperties(
            description=x.description,
            value=self.assignment(f"{x.name}={x.value}"),
        )

    def translate_variable_slider(self, props) -> VariableSliderProperties:
        x = self.legacy(old.VariableSlider, props)
        speed, duration = self.slider_timing(x.speedMultiplier)
        return VariableSliderProperties(
            description=x.description,
            duration=duration,
            fps="60",
            isAnimating=stringify(x.isAnimating),
            range=StrArray(type="array", items=[x.min, x.max]),
            speedMultiplier=speed,
            value=self.assignment(f"{x.name}={x.value}"),
        )

    def translate_vector(self, props) -> VectorProperties:
        x = self.legacy(old.VectorProperties, props)
        return VectorProperties(
            color=x.color,
            components=x.components,
            description=x.description,
            end=stringify(x.end),
            label=x.label,
            labelVisible=stringify(x.labelVisible),
            opacity=x.opacity,
            size=x.size,
            start=stringify(x.start),
            tail=x.tail,
            **self.visibility(x),
            width=x.width,
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_vector_field(self, props) -> VectorFieldProperties:
        x = self.legacy(old.VectorFieldProperties, props)
        counts = [
            capped_samples(count, MAX_SAMPLES["vector_field"])
            for count in self.vector_field_samples(x.samples)
        ]
        samples1, range_x = self.flatten_zero_samples(counts[0], x.rangeX)
        samples2, range_y = self.flatten_zero_samples(counts[1], x.rangeY)
        samples3, range_z = self.flatten_zero_samples(counts[2], x.rangeZ)
        return VectorFieldProperties(
            color=x.color,
            description=x.description,
            domain=ExprArray(
                type="array",
                items=[
                    ExprObj(
                        type="expr",
                        expr=range_x,
                    ),
                    ExprObj(
                        type="expr",
                        expr=range_y,
                    ),
                    ExprObj(
                        type="expr",
                        expr=range_z,
                    ),
                ],
            ),
            end=stringify(x.end),
            expr=self.item_function(x.expr),
            opacity=x.opacity,
            samples1=samples1,
            samples2=samples2,
            samples3=samples3,
            scale=x.scale,
            size=x.size,
            start=stringify(x.start),
            **self.visibility(x),
            width=x.width,
            zBias=x.zBias,
            zOrder="",
            zIndex=self.z_index(x),
        )

    def translate_item(self, item, item_id) -> MathItemUnion:
        translated = self._translate_item(item, item_id)
        # After translation, so a legacy `_f(x,y)=…` keeps its own left side.
        properties, removed = definitions.rewrite_properties(
            translated.properties.model_dump()
        )
        for key, definition in removed:
            self.log.warning(
                f"Removed a definition in {key}, kept its value: {definition}"
            )
        # Outside _translate_item's rewrite chain, so the values it writes itself
        # (the camera, legacy defaults) are fenced too.
        properties = brackets.fence_properties(properties)
        # After the paren fence, which braces `x^(2)`, so `x^{a}^(2)` joins too.
        properties = scripts.rewrite_properties(parens.fence_properties(properties))
        properties = primes.rewrite_properties(properties)
        return translated.model_copy(
            update={"properties": type(translated.properties)(**properties)}
        )

    def _translate_item(self, item, item_id) -> MathItemUnion:
        copy = deepcopy(item)
        item_type = copy["type"]
        del copy["type"]
        self.log.set_prefix(item_id)
        self.item_id = item_id
        self.item_type = item_type
        copy = self.rewrite_operators(
            self.rewrite_pdiff(self.rewrite_mathjs3(self.rewrite_mathquill(copy)))
        )

        if item_type == "AXIS":
            return AxisItem(
                id=item_id,
                type="AXIS",
                properties=self.translate_axis(copy),
            )

        if item_type == "BOOLEAN_VARIABLE":
            return BooleanVariableItem(
                id=item_id,
                type="BOOLEAN_VARIABLE",
                properties=self.translate_boolean_variable(copy),
            )

        if item_type == "CAMERA":
            return CameraItem(
                id=item_id,
                type="CAMERA",
                properties=self.translate_camera(copy),
            )

        if item_type == "EXPLICIT_SURFACE":
            return ExplicitSurfaceItem(
                id=item_id,
                type="EXPLICIT_SURFACE",
                properties=self.translate_explicit_surface(copy),
            )

        if item_type == "EXPLICIT_SURFACE_POLAR":
            return ExplicitSurfacePolarItem(
                id=item_id,
                type="EXPLICIT_SURFACE_POLAR",
                properties=self.translate_explicit_surface_polar(copy),
            )

        if item_type == "FOLDER":
            return FolderItem(
                id=item_id,
                type="FOLDER",
                properties=self.translate_folder(copy),
            )

        if item_type == "GRID":
            return GridItem(
                id=item_id,
                type="GRID",
                properties=self.translate_grid(copy),
            )

        if item_type == "IMPLICIT_SURFACE":
            return ImplicitSurfaceItem(
                id=item_id,
                type="IMPLICIT_SURFACE",
                properties=self.translate_implicit_surface(copy),
            )

        if item_type == "LINE":
            return LineItem(
                id=item_id,
                type="LINE",
                properties=self.translate_line(copy),
            )

        if item_type == "PARAMETRIC_CURVE":
            return ParametricCurveItem(
                id=item_id,
                type="PARAMETRIC_CURVE",
                properties=self.translate_parametric_curve(copy),
            )

        if item_type == "PARAMETRIC_SURFACE":
            return ParametricSurfaceItem(
                id=item_id,
                type="PARAMETRIC_SURFACE",
                properties=self.translate_parametric_surface(copy),
            )

        if item_type == "POINT":
            return PointItem(
                id=item_id,
                type="POINT",
                properties=self.translate_point(copy),
            )

        if item_type == "VARIABLE":
            return VariableItem(
                id=item_id,
                type="VARIABLE",
                properties=self.translate_variable(copy),
            )

        if item_type == "VARIABLE_SLIDER":
            return VariableSliderItem(
                id=item_id,
                type="VARIABLE_SLIDER",
                properties=self.translate_variable_slider(copy),
            )

        if item_type == "VECTOR":
            return VectorItem(
                id=item_id,
                type="VECTOR",
                properties=self.translate_vector(copy),
            )

        if item_type == "VECTOR_FIELD":
            return VectorFieldItem(
                id=item_id,
                type="VECTOR_FIELD",
                properties=self.translate_vector_field(copy),
            )

        raise NotImplementedError(f"Unknown item type: {item_type}")
