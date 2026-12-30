import { useEffect } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { SceneBuilder } from "@math3d/mock-api";
import { loadIntoStore } from "@/test_util/storeWithScene";
import type { ViewportHooks } from "@math3d/viewport-spec";
import * as Sentry from "@sentry/react";
import { getStore } from "@/store/store";
import { threeViewport } from "@/test_util/threeViewport";
import { renderWithRouter } from "@/test_util/routerTesting";
import { stubKnotLoaderSupport } from "@/test_util/knotLoaderSupport";
import type { ThreeViewportProps } from "@/test_util/threeViewport";
import ThreeViewport from "./ThreeViewport";

const loadScene = (store: ReturnType<typeof getStore>) => {
  const scene = new SceneBuilder();
  loadIntoStore(store, scene);
};

const renderViewport = async (url = "/") => {
  const store = getStore();
  loadScene(store);
  await renderWithRouter(
    <Provider store={store}>
      <ThreeViewport label="3D view" />
    </Provider>,
    { url },
  );
  return { store };
};

test("ready holds only for the scene load whose renderer settled", async () => {
  const mounted: ViewportHooks[] = [];
  const Records = ({ hooks }: ThreeViewportProps) => {
    useEffect(() => {
      mounted.push(hooks);
    }, [hooks]);
    return null;
  };
  threeViewport.Component = Records;
  const { store } = await renderViewport();
  const scene = screen.getByTestId("scene");
  await waitFor(() => expect(mounted).toHaveLength(1));
  const [first] = mounted;

  act(() => first.onReady());
  expect(scene).toHaveAttribute("data-scene-ready", "true");

  act(() => loadScene(store));
  expect(scene).not.toHaveAttribute("data-scene-ready");
  await waitFor(() => expect(mounted.at(-1)).not.toBe(first));

  act(() => mounted.at(-1)?.onReady());
  // The first load's renderer settling late changes nothing.
  act(() => first.onReady());
  expect(scene).toHaveAttribute("data-scene-ready", "true");
});

test("one loading knot runs from before the scene arrives until the first draw", async () => {
  const { posted, terminate } = stubKnotLoaderSupport();
  const mounted: ViewportHooks[] = [];
  const Records = ({ hooks }: ThreeViewportProps) => {
    useEffect(() => {
      mounted.push(hooks);
    }, [hooks]);
    return null;
  };
  threeViewport.Component = Records;
  const store = getStore();
  await renderWithRouter(
    <Provider store={store}>
      <ThreeViewport label="3D view" />
    </Provider>,
  );
  const knot = screen.getByRole("progressbar", { name: "Loading scene" });
  expect(posted.at(-1)).toEqual({ type: "stage", stage: "fetching" });

  act(() => loadScene(store));
  await waitFor(() => expect(mounted).toHaveLength(1));

  // The same element: a remounted knot would start its delay over.
  expect(screen.getByRole("progressbar")).toBe(knot);
  expect(posted.at(-1)).toEqual({ type: "stage", stage: "building" });
  // Screen readers skip what's inside an img.
  expect(screen.getByRole("img", { name: "3D view" })).not.toContainElement(
    knot,
  );

  // No onReady: a scene animating a slider is drawn but never settles.
  act(() => mounted[0].onDrawn());

  expect(posted.at(-1)).toEqual({ type: "stage", stage: "done" });
  await waitFor(() => expect(knot).not.toBeInTheDocument());
  expect(terminate).toHaveBeenCalled();

  // The next scene gets a knot of its own.
  act(() => loadScene(store));
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
});

test("a scene that can't be drawn for want of a camera shows no loading knot", async () => {
  stubKnotLoaderSupport();
  const { store } = await renderViewport();
  const scene = new SceneBuilder();
  scene.items = scene.items.filter((item) => item.id !== "camera");
  act(() => loadIntoStore(store, scene));
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("a render error marks the scene failed and is announced", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  stubKnotLoaderSupport();
  threeViewport.Component = () => {
    throw new Error("lost the device");
  };
  await renderViewport();

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This scene couldn't be drawn.",
  );
  expect(screen.getByTestId("scene")).toHaveAttribute(
    "data-scene-error",
    "error",
  );
  // The knot would cover the message.
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("an unsupported browser is told so", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const noBackend = new Error("no backend");
  const Unsupported = ({ hooks }: ThreeViewportProps) => {
    useEffect(() => hooks.onUnsupported(noBackend), [hooks]);
    return null;
  };
  threeViewport.Component = Unsupported;
  await renderViewport();

  expect(
    await screen.findByText(
      "This browser can't draw 3D scenes. It needs WebGL 2 or WebGPU.",
    ),
  ).toBeInTheDocument();
  // An img would hide the message from screen readers.
  expect(screen.queryByRole("img")).toBeNull();
  // The default renderer has no other to switch to.
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByTestId("scene")).toHaveAttribute(
    "data-scene-error",
    "unsupported",
  );
  expect(warn).toHaveBeenCalledWith(noBackend);
  expect(Sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
    "three.js unsupported: no backend",
    { level: "info" },
  );
});

test.each([
  { url: "/", transparency: undefined },
  { url: "/?oit=0", transparency: "ordered" },
  { url: "/?oit=blend", transparency: "blend" },
])(
  "$url asks the renderer for transparency $transparency",
  async ({ url, transparency }) => {
    const Renderer = vi.fn((_props: ThreeViewportProps) => null);
    threeViewport.Component = Renderer;
    await renderViewport(url);
    await waitFor(() => expect(Renderer).toHaveBeenCalled());
    expect(Renderer.mock.lastCall?.[0].transparency).toBe(transparency);
  },
);

test.each([
  { url: "/", shading: undefined },
  { url: "/?gloss=0", shading: "matte" },
])("$url asks the renderer for shading $shading", async ({ url, shading }) => {
  const Renderer = vi.fn((_props: ThreeViewportProps) => null);
  threeViewport.Component = Renderer;
  await renderViewport(url);
  await waitFor(() => expect(Renderer).toHaveBeenCalled());
  expect(Renderer.mock.lastCall?.[0].shading).toBe(shading);
});
