import { expect, test } from "vitest";
import { renderTestApp, screen, user, waitFor } from "@/test_util";
import { addItem, getItemByTestId } from "@/test_util/mathItems";
import { entries } from "@/features/editor/addObject/entries";

const MAIN_FIELDS = [
  ["Point", "Coordinates"],
  ["Line", "Coordinates"],
  ["Vector", "Components"],
  ["Parametric Curve", "Expression"],
  ["Parametric Surface", "Expression"],
  ["Explicit Surface", "Expression"],
  ["Explicit Surface (Polar)", "Expression"],
  ["Implicit Surface", "Left-hand side"],
  ["Vector Field", "Expression"],
  ["Variable or Function", "Value (left-hand side)"],
  ["Piecewise Function", "Value (left-hand side)"],
  ["Variable Slider", "Value (left-hand side)"],
  ["Toggle Switch", "Switch name"],
  ["Folder", "Description"],
];

test.each(MAIN_FIELDS)("adding a %s focuses its %s", async (label, field) => {
  const { store } = await renderTestApp("/");
  await screen.findByLabelText("Settings for Explicit Surface");

  await addItem(label);

  const { activeItemId = "" } = store.getState().scene;
  await waitFor(() =>
    expect(document.activeElement).toHaveAccessibleName(field),
  );
  expect(getItemByTestId(activeItemId)).toContainElement(
    document.activeElement as HTMLElement,
  );
});

test("every menu entry has a row above", () => {
  expect(MAIN_FIELDS.map(([label]) => label).sort()).toEqual(
    entries.map(({ label }) => label).sort(),
  );
});

test("typing after adding a folder replaces its description", async () => {
  await renderTestApp("/");
  await screen.findByLabelText("Settings for Explicit Surface");
  await addItem("Folder");
  await waitFor(() => expect(document.activeElement).toHaveValue("Folder"));

  await user.keyboard("Curves");

  expect(document.activeElement).toHaveValue("Curves");
});
