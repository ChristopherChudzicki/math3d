import { expect, test } from "vitest";
import { makeItem } from "@math3d/mock-api";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { MathItem } from "@math3d/mathitem-configs";
import { reconcile } from "./reconcile";

const folder = makeItem(MIT.Folder);
// Not the default, so a fitted item shows whether its stored values were kept.
const point = makeItem(MIT.Point, { description: "Not the default" });
const camera = makeItem(MIT.Camera);

const contentOf = (items: unknown[], itemOrder: Record<string, string[]>) => ({
  items: items as MathItem[],
  itemOrder,
});

const goodOrder = {
  main: [folder.id],
  setup: [camera.id],
  [folder.id]: [point.id],
};

test("returns a well-formed draft as it is", () => {
  const content = contentOf([folder, point, camera], goodOrder);
  expect(reconcile(content)).toEqual(content);
});

test("a property the item config added takes a new item's default", () => {
  const { isCollapsed, ...before } = folder.properties;
  const old = { ...folder, properties: before };
  const fitted = reconcile(contentOf([old, point, camera], goodOrder));

  // `folder` is a new item, so its `isCollapsed` is the default.
  expect(fitted?.items[0]).toEqual(folder);
});

test("a property the item config doesn't have is dropped", () => {
  const extra = { ...point, properties: { ...point.properties, gone: "1" } };
  const fitted = reconcile(contentOf([folder, extra, camera], goodOrder));

  expect(fitted?.items[1]).toEqual(point);
});

test("rejects an unknown item type", () => {
  const items = [folder, { ...point, type: "Nope" }, camera];
  expect(reconcile(contentOf(items, goodOrder))).toBeNull();
});

test.each([
  ["no main folder", { setup: [camera.id] }],
  ["no setup folder", { main: [] }],
  [
    "an ordered id with no item",
    { ...goodOrder, main: [folder.id, "missing"] },
  ],
  ["an order key that isn't a folder", { ...goodOrder, [point.id]: [] }],
])("rejects an order with %s", (_label, itemOrder) => {
  expect(reconcile(contentOf([folder, point, camera], itemOrder))).toBeNull();
});

test("accepts an order key left behind by a deleted folder", () => {
  const itemOrder = { ...goodOrder, "deleted-folder": [] };
  expect(
    reconcile(contentOf([folder, point, camera], itemOrder)),
  ).not.toBeNull();
});
