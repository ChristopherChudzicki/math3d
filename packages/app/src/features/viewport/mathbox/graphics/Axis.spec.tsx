import React from "react";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import invariant from "tiny-invariant";
import { SceneBuilder } from "@math3d/mock-api";
import { isMathGraphic } from "@math3d/mathitem-configs";
import { storeWithScene } from "@/test_util/storeWithScene";
import { Graphic } from "./Graphic";

vi.mock("mathbox-react", async () => ({
  ...(await vi.importActual<object>("@/__mocks__/mathbox-react")),
  Group: ({ children }: React.PropsWithChildren) => children,
  // An axis's only array holds its label's position.
  Array: ({ data }: { data: unknown }) => (
    <div data-testid="label-position">{JSON.stringify(data)}</div>
  ),
}));

test("an axis whose max has no valid value is labelled at a new axis's max", () => {
  const scene = new SceneBuilder().axis("y", { max: "-2,7" });
  const item = scene.items.find((x) => x.id === "axis-y");
  invariant(item && isMathGraphic(item));
  render(
    <Provider store={storeWithScene(scene)}>
      <Graphic item={item} />
    </Provider>,
  );
  expect(screen.getByTestId("label-position")).toHaveTextContent("[0,5,0]");
});
