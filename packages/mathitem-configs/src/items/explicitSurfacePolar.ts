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
  EvaluatedDomain2,
  MAX_SAMPLES,
} from "../shared";

interface ExplicitSurfacePolarProperties {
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

const defaultValues: ExplicitSurfacePolarProperties = {
  description: "Explicit Surface (Polar)",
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
    params: ["r", "\\theta"],
    rhs: "\\frac{1}{4}\\cdot r^2\\cdot\\cos\\left(3\\theta\\right)",
  },
  domain: {
    type: "array",
    items: [
      {
        type: "function",
        params: ["\\theta"],
        rhs: "\\left[0,3\\right]",
      },
      {
        type: "function",
        params: ["r"],
        rhs: "\\left[-\\pi,\\pi\\right]",
      },
    ],
  },
  colorExpr: {
    type: "function",
    params: ["x", "y", "z", "r", "\\theta"],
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
  MathItemType.ExplicitSurfacePolar,
  ExplicitSurfacePolarProperties
> = (id) => ({
  id,
  type: MathItemType.ExplicitSurfacePolar,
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
  colorExpr: (x: number, y: number, z: number, u: number, v: number) => number;
};

const config: IMathItemConfig<
  MathItemType.ExplicitSurfacePolar,
  ExplicitSurfacePolarProperties,
  EvaluatedProperties
> = {
  type: MathItemType.ExplicitSurfacePolar,
  label: "Explicit Surface (Polar)",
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
      validate: validators.realFunc[5][1],
    },
    color,
    description,
    gridOpacity,
    grid1,
    grid2,
    gridWidth,
    opacity,
    domain: domain2,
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

type ExplicitSurfacePolar = IMathItem<
  MathItemType.ExplicitSurfacePolar,
  ExplicitSurfacePolarProperties
>;

export type {
  ExplicitSurfacePolar,
  ExplicitSurfacePolarProperties,
  EvaluatedProperties,
};
export { config };
