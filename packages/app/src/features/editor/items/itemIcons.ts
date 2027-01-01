import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { MathGraphicType } from "@math3d/mathitem-configs";
import type { IconifyIcon } from "@iconify/react/offline";

/**
 * A 24-unit icon in the solid style these share: filled shapes and thick
 * strokes. Lucide's thin outlines fade at 18px on a mid-tone color.
 */
const solid = (strokeWidth: number, shapes: string): IconifyIcon => ({
  width: 24,
  height: 24,
  body: `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${strokeWidth}">${shapes}</g>`,
});

const filled = (d: string) =>
  `<path fill="currentColor" stroke-width="1" d="${d}"/>`;

/** One icon for every kind of surface: their equations tell them apart. */
const surface = solid(
  1,
  filled("M7 6.5C11 3 16 9.5 22.5 6L17 17.5C11 21 7.5 14.5 1.5 18Z"),
);

/** Every graphic's icon, and the folder's. Other types have none. */
const itemIcons: Record<MathGraphicType | MIT.Folder, IconifyIcon> &
  Partial<Record<MIT, IconifyIcon>> = {
  [MIT.Point]: solid(
    1,
    `<circle fill="currentColor" cx="12" cy="12" r="4.5"/>`,
  ),
  [MIT.Line]: solid(
    2.25,
    `<path d="M5 19L19 5"/><circle fill="currentColor" stroke="none" cx="5" cy="19" r="3"/><circle fill="currentColor" stroke="none" cx="19" cy="5" r="3"/>`,
  ),
  [MIT.Vector]: solid(
    2.5,
    `<path d="M4 20L15 9"/>${filled("M20.5 3.5L17.3 13L11 6.7Z")}`,
  ),
  [MIT.ParametricCurve]: solid(
    2.5,
    `<path d="M3.5 15C6.5 3 10 3 12 12S17.5 21 20.5 9"/>`,
  ),
  [MIT.ExplicitSurface]: surface,
  [MIT.ExplicitSurfacePolar]: surface,
  [MIT.ImplicitSurface]: surface,
  [MIT.ParametricSurface]: surface,
  [MIT.VectorField]: solid(
    2,
    `<path d="M3.5 20.5L4.1 12M10.5 19.5L12.5 10M16 21L19.3 14"/>${filled(
      "M4.5 7L7.35 13.2L.75 12.7ZM13.5 5L15.5 11.5L9 10.2ZM21.5 9.5L21.9 16.3L15.9 13.5Z",
    )}`,
  ),
  [MIT.Axis]: solid(2.25, `<path d="M2 16H22M5 10V16M12 7V16M19 10V16"/>`),
  [MIT.Grid]: solid(2.25, `<path d="M8.5 3V21M15.5 3V21M3 8.5H21M3 15.5H21"/>`),
  // Lucide's folder, filled.
  [MIT.Folder]: solid(
    2,
    `<path fill="currentColor" d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>`,
  ),
};

export default itemIcons;
