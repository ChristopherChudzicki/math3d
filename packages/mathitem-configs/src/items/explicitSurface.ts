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
  shaded,
  samples1,
  visibilityProps,
  samples2,
  zBias,
  zIndex,
  zOrder,
  domain2,
  MAX_SAMPLES,
} from "../shared";
import type { EvaluatedDomain2 } from "../shared";

interface ExplicitSurfaceProperties {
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

const defaultValues: ExplicitSurfaceProperties = {
  description: "Explicit Surface",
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
    params: ["x", "y"],
    rhs: "x^2-y^2",
  },
  domain: {
    type: "array",
    items: [
      {
        type: "function",
        params: ["y"],
        rhs: "\\left[-5,5\\right]",
      },
      {
        type: "function",
        params: ["x"],
        rhs: "\\left[-5,5\\right]",
      },
    ],
  },
  colorExpr: {
    type: "function",
    params: ["x", "y", "z"],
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
  MathItemType.ExplicitSurface,
  ExplicitSurfaceProperties
> = (id) => ({
  id,
  type: MathItemType.ExplicitSurface,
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
  expr: (x: number, y: number) => number;
  colorExpr: (x: number, y: number, z: number) => number;
};

const config: IMathItemConfig<
  MathItemType.ExplicitSurface,
  ExplicitSurfaceProperties,
  EvaluatedProperties
> = {
  type: MathItemType.ExplicitSurface,
  label: "Explicit Surface",
  properties: {
    expr: {
      name: "expr",
      label: "Expression",
      widget: WidgetType.MathValue,
      validate: validators.realFunc[2][1],
    },
    colorExpr: {
      name: "colorExpr",
      label: "Color Expression",
      widget: WidgetType.MathValue,
      validate: validators.realFunc[3][1],
    },
    domain: domain2,
    color,
    description,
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
    "gridOpacity",
    "grid1",
    "grid2",
    "gridWidth",
    "opacity",
    "shaded",
    "samples1",
    "samples2",
    "calculatedVisibility",
    "zBias",
    "zOrder",
  ],
  make,
};

type ExplicitSurface = IMathItem<
  MathItemType.ExplicitSurface,
  ExplicitSurfaceProperties
>;

export type { ExplicitSurface, ExplicitSurfaceProperties, EvaluatedProperties };
export { config };
