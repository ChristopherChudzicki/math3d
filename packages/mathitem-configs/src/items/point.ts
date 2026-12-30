import { validators } from "@math3d/validators";
import { MathItemType, WidgetType } from "../constants";
import type {
  IMathItem,
  IMathItemConfig,
  MathItemGenerator,
} from "../interfaces";
import {
  color,
  description,
  label,
  labelVisible,
  opacity,
  size,
  visibilityProps,
  zBias,
  zIndex,
  zOrder,
} from "../shared";

interface PointProperties {
  description: string;
  color: string;
  visible: boolean;
  calculatedVisibility: string;
  useCalculatedVisibility: boolean;

  opacity: string;
  zIndex: string;
  zBias: string;
  zOrder: string;

  label: string;
  labelVisible: string;
  coords: string;
  size: string;
}

interface EvaluatedProperties {
  color: string;
  calculatedVisibility: boolean;
  opacity: number;
  zBias: number;
  zIndex: number;
  zOrder: number | undefined;
  labelVisible: boolean;
  coords: [number, number, number][];
  size: number;
}

const defaultValues: PointProperties = {
  coords: "\\left[0,0,0\\right]",
  description: "Point",
  size: "8",
  visible: true,
  calculatedVisibility: "",
  useCalculatedVisibility: false,
  color: "#3090ff",
  opacity: "1",
  zIndex: "0",
  zBias: "0",
  zOrder: "",
  label: "",
  labelVisible: "false",
};

const make: MathItemGenerator<MathItemType.Point, PointProperties> = (id) => ({
  id,
  type: MathItemType.Point,
  properties: { ...defaultValues },
});

const config: IMathItemConfig<
  MathItemType.Point,
  PointProperties,
  EvaluatedProperties
> = {
  type: MathItemType.Point,
  label: "Point",
  properties: {
    color,
    coords: {
      name: "coords",
      label: "Coordinates",
      widget: WidgetType.MathValue,
      validate: validators.oneOrMany(validators.realVec[3]),
    },
    description,
    label,
    labelVisible,
    opacity,
    size,
    zBias,
    zIndex,
    zOrder,
    ...visibilityProps,
  },
  settingsProperties: [
    "color",
    "label",
    "labelVisible",
    "opacity",
    "size",
    "calculatedVisibility",
    "zBias",
  ],
  make,
};

type Point = IMathItem<MathItemType.Point, PointProperties>;

export type { Point, PointProperties, EvaluatedProperties };
export { config };
