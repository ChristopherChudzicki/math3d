import {
  addableTypes,
  mathItemConfigs,
  MathItemType,
} from "@math3d/mathitem-configs";
import type { NewItem } from "@/store/scene/state/scene.slice";
import { CASES_TEMPLATE } from "@/ui/MathLive/options";

type Entry = {
  label: string;
  payload: NewItem;
};

const PIECEWISE = "Piecewise Function";

/** A Variable preset: `f(x)` defined by a two-piece `cases`. */
const piecewise: Entry = {
  label: PIECEWISE,
  payload: {
    type: MathItemType.Variable,
    properties: {
      description: PIECEWISE,
      value: {
        type: "assignment",
        lhs: "f\\left(x\\right)",
        // `#?` is MathLive's insert syntax; stored LaTeX needs \placeholder{}.
        rhs: CASES_TEMPLATE.replaceAll("#?", "\\placeholder{}"),
      },
    },
  },
};

const entries: Entry[] = addableTypes.flatMap((type) => {
  const entry = {
    label: mathItemConfigs[type].label,
    payload: { type },
  };
  return type === MathItemType.Variable ? [entry, piecewise] : [entry];
});

export default entries;
