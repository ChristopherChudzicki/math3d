import {
  MathItem,
  mathItemConfigs,
  MathItemType,
} from "@math3d/mathitem-configs";
import type { Scene as IScene } from "@math3d/api";
import { faker } from "@faker-js/faker/locale/en";
import { uniqueId } from "lodash-es";
import invariant from "tiny-invariant";

const makeItem = <T extends MathItemType>(
  type: T,
  props: Partial<MathItem<T>["properties"]> = {},
  id = uniqueId(),
): MathItem<T> => {
  const item = mathItemConfigs[type].make(id) as MathItem<T>;
  item.properties = {
    ...item.properties,
    ...props,
  };
  return item;
};

/**
 * A scene as the mock db stores it. `imageUrl` is computed per response by the
 * real API and only appears in its list responses (MiniScene). Here it is
 * stored, so unlike the real one it doesn't change when the content is saved.
 */
type SceneRecord = IScene & { imageUrl: string | null };

const makeSceneFromItems = (
  items: MathItem[],
  sceneProps: Partial<Omit<SceneRecord, "items" | "itemOrder">> = {},
) => {
  const folder = makeItem(MathItemType.Folder);
  const scene: SceneRecord = {
    items: [folder, ...items].sort((a, b) => a.id.localeCompare(b.id)),
    itemOrder: {
      main: [folder.id],
      [folder.id]: items.map((item) => item.id),
      setup: [],
    },
    title: faker.lorem.words(),
    key: faker.string.uuid(),
    createdDate: faker.date.past().toISOString(),
    modifiedDate: faker.date.past().toISOString(),
    author: null,
    archived: false,
    isLegacy: false,
    imageUrl: null,
    ...sceneProps,
  };
  return scene;
};

const SceneIds = new WeakMap<SceneBuilder, number>();
const getNextId = (scene: SceneBuilder): string => {
  const id = SceneIds.get(scene) ?? 0;
  SceneIds.set(scene, id + 1);
  return String(id);
};

class SceneBuilder implements IScene {
  items: MathItem[] = [];

  itemOrder: Record<string, string[]> = {
    main: [],
    setup: [],
  };

  title: string;

  key: string;

  createdDate: string;

  modifiedDate: string;

  archived: boolean;

  isLegacy: boolean;

  author: number | null;

  constructor(
    opts: Partial<IScene> = {},
    { setup = true }: { setup?: boolean } = {},
  ) {
    this.author = null;
    this.isLegacy = false;
    this.title = opts.title ?? faker.lorem.words();
    this.key = opts.key ?? faker.string.uuid();
    this.createdDate = opts.createdDate ?? faker.date.past().toISOString();
    this.modifiedDate =
      opts.modifiedDate ??
      faker.date
        .between({ from: this.createdDate, to: new Date().toISOString() })
        .toISOString();
    this.archived = opts.archived ?? false;

    if (setup) {
      this.#setupFolder();
    }
  }

  folder(
    opts?: Partial<MathItem<MathItemType.Folder>["properties"]>,
    id?: string,
  ) {
    return new Folder(this, "main", opts, id);
  }

  #ids = {
    mainFolder: "main",
    setupFolder: "setup",
    camera: "camera",
    cameraFolder: "cameraFolder",
    axesFolder: "axes",
    axisX: "axis-x",
    axisY: "axis-y",
    axisZ: "axis-z",
    gridXY: "grid-xy",
    gridYZ: "grid-yz",
    gridZX: "grid-zx",
  };

  #setupFolder() {
    const ids = this.#ids;
    const cameraFolder = makeItem(
      MathItemType.Folder,
      {
        description: "Camera Controls",
      },
      ids.cameraFolder,
    );
    addItemToScene(this, ids.setupFolder, cameraFolder);
    const camera = makeItem(MathItemType.Camera, {}, ids.camera);
    addItemToScene(this, ids.cameraFolder, camera);

    const axesFolder = makeItem(
      MathItemType.Folder,
      {
        description: "Axes and Grids",
      },
      ids.axesFolder,
    );

    addItemToScene(this, ids.setupFolder, axesFolder);
    const axisX = makeItem(MathItemType.Axis, { axis: "x" }, ids.axisX);
    const axisY = makeItem(
      MathItemType.Axis,
      { axis: "y", label: "y" },
      ids.axisY,
    );
    const axisZ = makeItem(
      MathItemType.Axis,
      { axis: "z", label: "z", scale: "1/2" },
      ids.axisZ,
    );
    const gridXY = makeItem(
      MathItemType.Grid,
      { axes: "xy", visible: true },
      ids.gridXY,
    );
    const gridYZ = makeItem(
      MathItemType.Grid,
      { axes: "yz", visible: false },
      ids.gridYZ,
    );
    const gridZX = makeItem(
      MathItemType.Grid,
      { axes: "zx", visible: false },
      ids.gridZX,
    );
    addItemToScene(this, ids.axesFolder, axisX);
    addItemToScene(this, ids.axesFolder, axisY);
    addItemToScene(this, ids.axesFolder, axisZ);
    addItemToScene(this, ids.axesFolder, gridXY);
    addItemToScene(this, ids.axesFolder, gridYZ);
    addItemToScene(this, ids.axesFolder, gridZX);
  }

  camera(opts?: Partial<MathItem<MathItemType.Camera>["properties"]>) {
    const item = this.items.find((x) => x.id === this.#ids.camera);
    invariant(item, "Camera not found");
    item.properties = { ...item.properties, ...opts };
    return this;
  }

  axis(
    axis: "x" | "y" | "z",
    opts?: Partial<MathItem<MathItemType.Axis>["properties"]>,
  ) {
    const id = {
      x: this.#ids.axisX,
      y: this.#ids.axisY,
      z: this.#ids.axisZ,
    }[axis];
    const item = this.items.find((x) => x.id === id);
    invariant(item, "Axis not found");
    item.properties = { ...item.properties, ...opts };
    return this;
  }

  grid(
    axes: "xy" | "yz" | "zx",
    opts?: Partial<MathItem<MathItemType.Grid>["properties"]>,
  ) {
    const id = {
      xy: this.#ids.gridXY,
      yz: this.#ids.gridYZ,
      zx: this.#ids.gridZX,
    }[axes];
    const item = this.items.find((x) => x.id === id);
    invariant(item, "Grid not found");
    item.properties = { ...item.properties, ...opts };
    return this;
  }

  json(): IScene {
    return {
      title: this.title,
      key: this.key,
      createdDate: this.createdDate,
      modifiedDate: this.modifiedDate,
      items: this.items,
      itemOrder: this.itemOrder,
      archived: this.archived,
      author: this.author,
      isLegacy: this.isLegacy,
    };
  }
}

const addItemToScene = (
  scene: SceneBuilder,
  parentId: string,
  item: MathItem,
) => {
  invariant(scene.itemOrder[parentId], `Parent folder "${parentId}" not found`);
  invariant(
    !scene.items.find((x) => x.id === item.id),
    `Item with id "${item.id}" already exists`,
  );
  scene.items.push(item);
  scene.itemOrder[parentId].push(item.id);
  if (item.type === MathItemType.Folder) {
    // eslint-disable-next-line no-param-reassign
    scene.itemOrder[item.id] = [];
  }
};

class Folder {
  #scene: SceneBuilder;

  #item: MathItem<MathItemType.Folder>;

  constructor(
    scene: SceneBuilder,
    parentId: string,
    opts: Partial<MathItem<MathItemType.Folder>["properties"]> = {},
    id?: string,
  ) {
    this.#scene = scene;

    // Add the folder itself to the scene
    const item = makeItem(
      MathItemType.Folder,
      opts,
      id ?? getNextId(this.#scene),
    );
    addItemToScene(this.#scene, parentId, item);
    this.#item = item;
  }

  #add(item: MathItem) {
    invariant(
      item.type !== MathItemType.Folder,
      "Cannot add a folder to a folder",
    );
    addItemToScene(this.#scene, this.#item.id, item);
    return this;
  }

  item<T extends Exclude<MathItemType, MathItemType.Folder>>(
    type: T,
    opts: Partial<MathItem<T>["properties"]> = {},
    id?: string,
  ) {
    return this.#add(makeItem(type, opts, id ?? getNextId(this.#scene)));
  }

  axis(
    opts: Partial<MathItem<MathItemType.Axis>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Axis, opts, id);
  }

  booleanVariable(
    opts: Partial<MathItem<MathItemType.BooleanVariable>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.BooleanVariable, opts, id);
  }

  camera(
    opts: Partial<MathItem<MathItemType.Camera>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Camera, opts, id);
  }

  explicitSurface(
    opts: Partial<MathItem<MathItemType.ExplicitSurface>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.ExplicitSurface, opts, id);
  }

  explicitSurfacePolar(
    opts: Partial<
      MathItem<MathItemType.ExplicitSurfacePolar>["properties"]
    > = {},
    id?: string,
  ) {
    return this.item(MathItemType.ExplicitSurfacePolar, opts, id);
  }

  grid(
    opts: Partial<MathItem<MathItemType.Grid>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Grid, opts, id);
  }

  implicitSurface(
    opts: Partial<MathItem<MathItemType.ImplicitSurface>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.ImplicitSurface, opts, id);
  }

  line(
    opts: Partial<MathItem<MathItemType.Line>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Line, opts, id);
  }

  parametricCurve(
    opts: Partial<MathItem<MathItemType.ParametricCurve>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.ParametricCurve, opts, id);
  }

  parametricSurface(
    opts: Partial<MathItem<MathItemType.ParametricSurface>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.ParametricSurface, opts, id);
  }

  point(
    opts: Partial<MathItem<MathItemType.Point>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Point, opts, id);
  }

  variable(
    opts: Partial<MathItem<MathItemType.Variable>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Variable, opts, id);
  }

  variableSlider(
    opts: Partial<MathItem<MathItemType.VariableSlider>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.VariableSlider, opts, id);
  }

  vector(
    opts: Partial<MathItem<MathItemType.Vector>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.Vector, opts, id);
  }

  vectorField(
    opts: Partial<MathItem<MathItemType.VectorField>["properties"]> = {},
    id?: string,
  ) {
    return this.item(MathItemType.VectorField, opts, id);
  }
}

export { makeItem, makeSceneFromItems, SceneBuilder };
export type { SceneRecord };
