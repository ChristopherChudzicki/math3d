import { InstancedBufferGeometry, Mesh } from "three/webgpu";
import type { Object3D } from "three/webgpu";

const isMesh = (object: Object3D): object is Mesh => object instanceof Mesh;

const isInstanced = (
  object: Object3D,
): object is Mesh<InstancedBufferGeometry> =>
  isMesh(object) && object.geometry instanceof InstancedBufferGeometry;

/** `object`, which the test expects to be a mesh. */
export const asMesh = (object: Object3D): Mesh => {
  if (!isMesh(object)) throw new Error(`Expected a mesh, got ${object.type}.`);
  return object;
};

/** `object`, which the test expects to be a mesh of instances. */
export const asInstanced = (
  object: Object3D,
): Mesh<InstancedBufferGeometry> => {
  if (!isInstanced(object)) {
    throw new Error(`Expected an instanced mesh, got ${object.type}.`);
  }
  return object;
};
