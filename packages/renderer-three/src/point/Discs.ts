import type { Coords } from "@math3d/viewport-spec";
import { Instances } from "../instances/Instances";
import { isDrawable, put } from "../instances/points";
import { opacityOf } from "../shader/material";
import type { Transparency } from "../shader/material";
import {
  DISC_LAYOUT,
  DiscUniforms,
  SQUARE_TEMPLATE,
  edgeMaterial,
  fillMaterial,
} from "./discMaterial";
import type { DiscStyle } from "./discMaterial";

/**
 * Antialiased discs at points, a pixel size at view depth 1: MathBox's
 * `<Point>`. Points are in the coordinates of whatever holds `objects`.
 *
 * Like MathBox, it draws every disc's fill, then every disc's rim, so a rim's
 * depth write never hides a farther disc's fill.
 */
export class Discs {
  private readonly uniforms = new DiscUniforms();

  private readonly instances: Instances;

  /** Add these to the item's `Group`, keeping their `renderOrder`s 0 and 1. */
  readonly objects: Instances["meshes"];

  constructor(private readonly transparency: Transparency) {
    this.instances = new Instances(SQUARE_TEMPLATE, DISC_LAYOUT, [
      fillMaterial("opaque", transparency),
      edgeMaterial("opaque", transparency),
    ]);
    this.objects = this.instances.meshes;
    const [, edge] = this.objects;
    edge.renderOrder = 1;
    this.objects.forEach((mesh) => {
      mesh.userData.disc = this.uniforms;
    });
  }

  set(points: readonly Coords[], style: DiscStyle): void {
    this.uniforms.set(style);
    const opacity = opacityOf(style.color[3]);
    const [fill, edge] = this.objects;
    fill.material = fillMaterial(opacity, this.transparency);
    edge.material = edgeMaterial(opacity, this.transparency);
    // MathBox draws nothing at size 0, where the rim's padding alone would
    // draw, nor with no opacity, where the discs would still write depth.
    const drawn = style.diameter > 0 && style.color[3] > 0 ? points : [];
    this.instances.fill(drawn.length, (out) => {
      let count = 0;
      drawn.forEach((point) => {
        if (isDrawable(point)) {
          put(out, 3 * count, point);
          count += 1;
        }
      });
      return count;
    });
  }

  dispose(): void {
    this.instances.dispose();
  }
}
