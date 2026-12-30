import { Collection } from "@msw/data";
import { faker } from "@faker-js/faker";
import * as yup from "yup";
import type { IsEqual, SimplifyDeep } from "type-fest";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { MathItem } from "@math3d/mathitem-configs";
import type { Scene, User } from "@math3d/api";

import { makeSceneFromItems } from "./factories";
import type { SceneRecord } from "./factories";
import { sceneFixtures } from "./fixtures";

/**
 * Types a schema whose every field has a default as accepting any subset of
 * fields: yup types an object schema's input as its output, ignoring defaults.
 */
const allDefaulted = <T extends object>(
  schema: StandardSchemaV1<T, T>,
): StandardSchemaV1<Partial<T>, T> => schema;

const sceneSchema = yup.object({
  key: yup.string().default(() => faker.string.uuid()),
  title: yup
    .string()
    .nullable()
    .default(() => faker.lorem.sentence()),
  items: yup.mixed<Scene["items"]>().default(() => []),
  itemOrder: yup.mixed<Scene["itemOrder"]>().default(() => ({})),
  author: yup
    .number()
    .nullable()
    .default(() => faker.number.int()),
  archived: yup.boolean().default(false),
  createdDate: yup.string().default(() => faker.date.recent().toISOString()),
  modifiedDate: yup.string().default(() => faker.date.recent().toISOString()),
  isLegacy: yup.boolean().default(() => faker.datatype.boolean()),
  imageUrl: yup.string().nullable().default(null),
});

const userSchema = yup.object({
  id: yup.number().default(() => faker.number.int()),
  email: yup.string().default(() => faker.internet.email()),
});

const exampleSceneSchema = yup.object({
  sceneKey: yup.string().required(),
  position: yup.number().required(),
});

type Assert<T extends true> = T;
type DeepEqual<A, B> = IsEqual<SimplifyDeep<A>, SimplifyDeep<B>>;
// Catches a schema field the API lacks, which `toScene` would pass through;
// the seedDb signatures catch missing fields and nullability.
type _SceneMatchesApi = Assert<
  DeepEqual<yup.InferType<typeof sceneSchema>, Required<SceneRecord>>
>;

const db = {
  scene: new Collection({ schema: allDefaulted(sceneSchema) }),
  user: new Collection({ schema: allDefaulted(userSchema) }),
  exampleScene: new Collection({ schema: exampleSceneSchema }),
};

// Seeders return copies: `create` returns the stored record itself.
const addUser = async (user: Partial<User> = {}): Promise<User> =>
  structuredClone(await db.user.create(user));

const addScene = async (
  scene: Partial<SceneRecord> = {},
): Promise<SceneRecord> => {
  const { key } = scene;
  if (key !== undefined && db.scene.findFirst((q) => q.where({ key }))) {
    throw new Error(`A scene with key "${key}" already exists`);
  }
  return structuredClone(await db.scene.create(scene));
};

let nextExamplePosition = 0;

const seedDb = {
  withFixtures: async (): Promise<void> => {
    await Promise.all(Object.values(sceneFixtures).map((f) => addScene(f())));
  },
  withScene: addScene,
  withScenes(
    count: number,
    overrides?: Partial<SceneRecord>,
  ): Promise<SceneRecord[]> {
    return Promise.all(
      Array.from({ length: count }, () => addScene(overrides)),
    );
  },
  /**
   * Create a schene with given items in a single folder, in the given order
   */
  withSceneFromItems: (
    items: MathItem[],
    overrides: Partial<SceneRecord> = {},
  ) => {
    const scene = makeSceneFromItems(items, overrides);
    return addScene(scene);
  },
  /**
   * Create an empty scene listed last among the examples
   */
  withExampleScene: async (
    overrides: Partial<SceneRecord> & { title?: string } = {},
  ) => {
    // Taken before the first await, so concurrent calls list in call order.
    const position = nextExamplePosition;
    nextExamplePosition += 1;
    const scene = await addScene(makeSceneFromItems([], overrides));
    await db.exampleScene.create({ sceneKey: scene.key, position });
    // makeSceneFromItems titles every scene, and the override must be a string.
    return scene as SceneRecord & { title: string };
  },
  withUser: addUser,
};

await seedDb.withFixtures();

type SeedDb = typeof seedDb;

export default db;

export type { SeedDb };

export { seedDb };
