import { mathItemConfigs, MathItemType as MIT } from "@math3d/mathitem-configs";
import type { IconifyIcon } from "@iconify/react/offline";
import type { NewItem } from "@/store/scene/state/scene.slice";
import { CASES_TEMPLATE } from "@/ui/MathLive/options";
import itemIcons from "@/features/editor/items/itemIcons";

type Entry = {
  label: string;
  payload: NewItem;
  /** LaTeX for the form its math takes. */
  equation?: string;
  icon?: IconifyIcon;
};

type Group = { heading: string; entries: Entry[] };

const ofType = (type: MIT, equation?: string): Entry => ({
  label: mathItemConfigs[type].label,
  payload: { type },
  equation,
  icon: itemIcons[type],
});

const PIECEWISE = "Piecewise Function";

/** A Variable preset: `f(x)` defined by a two-piece `cases`. */
const piecewise: Entry = {
  label: PIECEWISE,
  payload: {
    type: MIT.Variable,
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

const groups: Group[] = [
  {
    heading: "Points and curves",
    entries: [
      ofType(MIT.Point),
      ofType(MIT.Line),
      ofType(MIT.Vector),
      ofType(MIT.ParametricCurve, "\\vec{r}(t)"),
    ],
  },
  {
    heading: "Surfaces and fields",
    entries: [
      ofType(MIT.ExplicitSurface, "z=f(x,y)"),
      ofType(MIT.ExplicitSurfacePolar, "z=f(r,\\theta)"),
      ofType(MIT.ImplicitSurface, "f(x,y,z)=g(x,y,z)"),
      ofType(MIT.ParametricSurface, "\\vec{r}(u,v)"),
      ofType(MIT.VectorField, "\\vec{F}(x,y,z)"),
    ],
  },
  {
    heading: "Definitions",
    entries: [
      ofType(MIT.Variable, "f(x)=x^2"),
      piecewise,
      ofType(MIT.VariableSlider),
      ofType(MIT.BooleanVariable),
    ],
  },
];

const folder = ofType(MIT.Folder);

const entries = [...groups.flatMap((group) => group.entries), folder];

export { entries, folder, groups };
export type { Entry };
