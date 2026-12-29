/**
 * The viewport renderers, in menu order. Each key is a `?renderer=` value and
 * a stored preference. `name` is the library, as the pill shows it;
 * `description` completes the pill's "You're using …".
 *
 * One is listed today; the list, `?renderer=`, the stored preference and the
 * controls for choosing are kept so another can be added (docs/adr/0015 has
 * the steps).
 */
const RENDERERS = {
  threejs: {
    name: "three.js",
    menuLabel: "Default",
    description: "the three.js renderer",
  },
} as const satisfies Record<
  string,
  { name: string; menuLabel: string; description: string }
>;

type Renderer = keyof typeof RENDERERS;

const DEFAULT_RENDERER: Renderer = "threejs";

const RENDERER_KEYS = Object.keys(RENDERERS) as Renderer[];

const isRenderer = (value: unknown): value is Renderer =>
  RENDERER_KEYS.includes(value as Renderer);

export { DEFAULT_RENDERER, RENDERERS, RENDERER_KEYS, isRenderer };
export type { Renderer };
