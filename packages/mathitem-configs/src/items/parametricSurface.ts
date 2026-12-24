import { ParseableArray, ParseableObjs } from "@math3d/parser";
import { validators } from "@math3d/validators";
import { DEFAULT_COLOR_RHS } from "./colorExprParams";
import { MathItemType, WidgetType } from "../constants";
import type {
  IMathItem,
  IMathItemConfig,
  MathItemGenerator,
} from "../interfaces";
import {
  color,
  description,
  gridOpacity,
  grid1,
  grid2,
  gridWidth,
  opacity,
  domain2,
  shaded,
  samples1,
  visibilityProps,
  samples2,
  zBias,
  zIndex,
  zOrder,
  MAX_SAMPLES,
} from "../shared";
import type { EvaluatedDomain2 } from "../shared";

interface ParametricSurfaceProperties {
  description: string;
  color: string;
  visible: boolean;
  calculatedVisibility: string;
  useCalculatedVisibility: boolean;
  opacity: string;
  zIndex: string;
  zBias: string;
  zOrder: string;

  shaded: string; // eval to boolean;
  expr: ParseableObjs["function"];
  domain: ParseableArray<ParseableObjs["function"]>;
  colorExpr: ParseableObjs["function"];
  gridOpacity: string;
  gridWidth: string;
  samples1: string;
  samples2: string;
  grid1: string;
  grid2: string;
}

const defaultValues: ParametricSurfaceProperties = {
  description: "Parametric Surface",
  color: "#3090FF",
  visible: true,
  calculatedVisibility: "",
  useCalculatedVisibility: false,
  opacity: "0.75",
  zIndex: "0",
  zBias: "0",
  zOrder: "",
  shaded: "true",
  expr: {
    type: "function",
    params: ["u", "v"],
    rhs: "\\left[u\\cdot\\cos\\left(v\\right),u\\cdot\\sin\\left(v\\right),u\\right]",
  },
  domain: {
    type: "array",
    items: [
      {
        type: "function",
        params: ["v"],
        rhs: "\\left[-3,3\\right]",
      },
      {
        type: "function",
        params: ["u"],
        rhs: "\\left[-\\pi,\\pi\\right]",
      },
    ],
  },
  colorExpr: {
    type: "function",
    params: ["x", "y", "z", "u", "v"],
    rhs: DEFAULT_COLOR_RHS,
  },
  gridOpacity: "0.5",
  gridWidth: "2",
  samples1: "64",
  samples2: "64",
  grid1: "8",
  grid2: "8",
};

const make: MathItemGenerator<
  MathItemType.ParametricSurface,
  ParametricSurfaceProperties
> = (id) => ({
  id,
  type: MathItemType.ParametricSurface,
  properties: { ...defaultValues },
});

type EvaluatedProperties = {
  gridOpacity: number;
  grid1: number;
  grid2: number;
  gridWidth: number;
  opacity: number;
  domain: EvaluatedDomain2;
  shaded: boolean;
  samples1: number;
  samples2: number;
  calculatedVisibility: boolean;
  zBias: number;
  zIndex: number;
  zOrder: number | undefined;
  expr: (u: number, v: number) => [number, number, number];
  colorExpr: (x: number, y: number, z: number, u: number, v: number) => number;
};

const config: IMathItemConfig<
  MathItemType.ParametricSurface,
  ParametricSurfaceProperties,
  EvaluatedProperties
> = {
  type: MathItemType.ParametricSurface,
  label: "Parametric Surface",
  properties: {
    expr: {
      name: "expr",
      label: "Expression",
      widget: WidgetType.MathValue,
      validate: validators.realFunc[2][3],
    },
    colorExpr: {
      name: "colorExpr",
      label: "Color Expression",
      widget: WidgetType.MathValue,
      validate: validators.realFunc[5][1],
    },
    color,
    description,
    domain: domain2,
    gridOpacity,
    grid1,
    grid2,
    gridWidth,
    opacity,
    shaded,
    samples1: samples1(MAX_SAMPLES.surface),
    samples2: samples2(MAX_SAMPLES.surface),
    ...visibilityProps,
    zBias,
    zIndex,
    zOrder,
  },
  settingsProperties: [
    "color",
    "calculatedVisibility",
    "gridOpacity",
    "grid1",
    "grid2",
    "gridWidth",
    "opacity",
    "shaded",
    "samples1",
    "samples2",
    "zBias",
    "zOrder",
  ],
  make,
};

type ParametricSurface = IMathItem<
  MathItemType.ParametricSurface,
  ParametricSurfaceProperties
>;

export type {
  ParametricSurface,
  ParametricSurfaceProperties,
  EvaluatedProperties,
};
export { config };
