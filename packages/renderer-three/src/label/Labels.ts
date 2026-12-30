import type { Coords, RGBA } from "@math3d/viewport-spec";
import { Instances, strideOf } from "../instances/Instances";
import { isDrawable, put } from "../instances/points";
import type { Transparency } from "../shader/material";
import { labelAtlas } from "./atlas";
import type { LabelAtlas, LabelText, LabelWeight, Slot } from "./LabelAtlas";
import {
  LABEL_LAYOUT,
  LabelUniforms,
  QUAD_TEMPLATE,
  labelMaterial,
} from "./labelMaterial";

export type LabelStyle = {
  weight: LabelWeight;
  /** CSS pixels from the anchor to the label's center, +y up the screen. */
  offset: readonly [number, number];
  /** MathBox's label gray when absent. */
  color?: RGBA;
  zBias?: number;
  zIndex?: number;
};

const MATHBOX_LABEL_COLOR: RGBA = [0.5, 0.5, 0.5, 1];

const STRIDE = strideOf(LABEL_LAYOUT);

/**
 * Text drawn at points, a fixed size on screen, depth-tested: MathBox's
 * `<Label>`. One mesh and one draw call for any number of labels; every
 * label's raster is in one shared atlas.
 */
export class Labels {
  private readonly instances: Instances;

  private readonly uniforms = new LabelUniforms();

  /** One per distinct string, each acquired once from the atlas. */
  private texts = new Map<string, LabelText>();

  private anchors: Coords[] = [];

  private anchorTexts: LabelText[] = [];

  /** Add it to the item's `Group`. */
  readonly mesh: Instances["mesh"];

  private readonly unsubscribe: () => void;

  constructor(
    transparency: Transparency,
    private readonly atlas: LabelAtlas = labelAtlas(),
  ) {
    this.instances = new Instances(
      QUAD_TEMPLATE,
      LABEL_LAYOUT,
      labelMaterial(transparency),
    );
    this.mesh = this.instances.mesh;
    this.mesh.userData.label = this.uniforms;
    this.unsubscribe = atlas.onRelayout(() => this.fill());
  }

  /**
   * Draws `text` at each of `positions`: one string for all, or one per
   * position. Positions are in the coordinates of whatever holds `mesh`.
   */
  set(
    positions: readonly Coords[],
    text: string | null | readonly (string | null)[],
    style: LabelStyle,
  ): void {
    const textAt = (i: number) =>
      typeof text === "string" || text === null ? text : text[i];
    const texts = new Map<string, LabelText>();
    const anchors: Coords[] = [];
    const anchorTexts: LabelText[] = [];
    positions.forEach((position, i) => {
      const string = textAt(i);
      if (!string || !isDrawable(position)) return;
      let label = texts.get(string);
      if (!label) {
        label = { text: string, weight: style.weight };
        texts.set(string, label);
      }
      anchors.push(position);
      anchorTexts.push(label);
    });
    // Acquires before releasing, so a string kept is never redrawn.
    texts.forEach((label) => this.atlas.acquire(label));
    this.texts.forEach((label) => this.atlas.release(label));
    this.texts = texts;
    this.anchors = anchors;
    this.anchorTexts = anchorTexts;

    const { uniforms } = this;
    uniforms.color.set(...(style.color ?? MATHBOX_LABEL_COLOR));
    uniforms.offset.set(...style.offset);
    uniforms.zBias = style.zBias ?? 0;
    uniforms.zIndex = style.zIndex ?? 0;
    this.fill();
  }

  dispose(): void {
    this.unsubscribe();
    this.texts.forEach((label) => this.atlas.release(label));
    this.texts.clear();
    this.instances.dispose();
  }

  private fill(): void {
    const { anchors, anchorTexts, atlas } = this;
    const slots = new Map<LabelText, Slot>();
    this.instances.fill(anchors.length, (out) => {
      anchors.forEach((anchor, i) => {
        const label = anchorTexts[i];
        let slot = slots.get(label);
        if (!slot) {
          slot = atlas.slot(label);
          slots.set(label, slot);
        }
        const offset = put(out, i * STRIDE, anchor);
        out[offset] = slot.x;
        out[offset + 1] = slot.y;
        out[offset + 2] = slot.width;
        out[offset + 3] = slot.height;
      });
      return anchors.length;
    });
  }
}
