import { describe, test, expect, vi } from "vitest";
import { HttpResponse, http } from "msw/http";
import { onlineManager } from "@tanstack/react-query";
import { server } from "@math3d/mock-api/node";
import { MathItemType } from "@math3d/mathitem-configs";
import { SceneBuilder, makeItem, seedDb, urls } from "@math3d/mock-api";
import {
  act,
  renderTestApp,
  screen,
  user,
  waitFor,
  waitForAppReady,
  within,
} from "@/test_util";
import { navigateTo } from "@/test_util/routerTesting";
import invariant from "tiny-invariant";
import * as Sentry from "@sentry/react";
import { stubKnotLoaderSupport } from "@/test_util/knotLoaderSupport";
import expectToast from "@/test_util/expectToast";
import sceneSlice from "@/store/scene/state/scene.slice";
import { legacySceneUrl } from "@/config/legacySceneUrl";

test.each([
  {
    url: "/?controls=1",
    controlsVisible: true,
    expectedInert: null,
    expectedHidden: null,
  },
  {
    url: "/",
    controlsVisible: true,
    expectedInert: null,
    expectedHidden: null,
  },
  {
    url: "/?controls=0",
    controlsVisible: false,
    expectedInert: "", // boolean attributes are either present ("") or not (null)
    expectedHidden: "true",
  },
])(
  "'controls' URL query parameter controls whether the controls are visible",
  async ({ controlsVisible, url, expectedHidden, expectedInert }) => {
    const { queryClient } = await renderTestApp(url);
    await waitForAppReady(queryClient);
    const expandBtn = screen.queryByRole("button", { name: "Expand Controls" });
    const collapseBtn = screen.queryByRole("button", {
      name: "Collapse Controls",
    });

    expect(!!expandBtn).toBe(!controlsVisible);
    expect(!!collapseBtn).toBe(controlsVisible);

    const btn = expandBtn ?? collapseBtn;
    invariant(btn, "Expected either expand or collapse button");
    const controlsId = btn.getAttribute("aria-controls");
    invariant(controlsId, "Expected aria-controls attribute");
    const controls = document.getElementById(controlsId);

    expect(controls?.getAttribute("inert")).toBe(expectedInert);
    expect(controls?.getAttribute("aria-hidden")).toBe(expectedHidden);
  },
);

test("Clicking the 'Expand/Collapse Controls' button toggles the controls and preserves hash", async () => {
  const { location } = await renderTestApp("#foo");
  const btn = screen.getByRole("button", { name: "Collapse Controls" });
  expect(location.current).toMatchObject({
    hash: "#foo",
    search: "",
  });
  await user.click(btn);
  expect(location.current).toMatchObject({
    hash: "#foo",
    search: "?controls=0",
  });
  await user.click(btn);
  expect(location.current).toMatchObject({
    hash: "#foo",
    search: "",
  });
});

test("Sets the document title from the loaded scene's title", async () => {
  const scene = await seedDb.withSceneFromItems([], { title: "My Torus" });
  await renderTestApp(`/${scene.key}`);
  await waitFor(() => {
    // Matches the format the OG Worker writes into <title> at the edge, so a
    // deep-linked scene shows the same tab title before and after app boot.
    expect(document.title).toBe("My Torus | Math3d");
  });
});

test("Uses the site default title for an untitled scene", async () => {
  // An untitled scene reads like the home page — the rich site default —
  // matching what the OG Worker leaves in <title> at the edge.
  document.title = "Math3d: Online 3d Graphing Calculator";
  const scene = await seedDb.withSceneFromItems([], { title: "" });
  const { queryClient } = await renderTestApp(`/${scene.key}`);
  await waitForAppReady(queryClient);
  expect(document.title).toBe("Math3d: Online 3d Graphing Calculator");
});

test("No-scene default falls back to document.title when default-title meta is absent", async () => {
  // Dev/tests may ship no <meta name="default-title">; the loader then falls
  // back to the static <title> and must not clobber it on the home route.
  document.title = "Static Head Title";
  const { queryClient } = await renderTestApp("/");
  await waitForAppReady(queryClient);
  expect(document.title).toBe("Static Head Title");
});

test("No-scene default reads the default-title meta when present", async () => {
  // The OG Worker rewrites <title> per-scene but leaves <meta name="default-title">
  // untouched, so the loader sources its no-scene default from the meta — not from
  // a possibly Worker-rewritten <title>.
  document.title = "Some Scene | Math3d"; // simulate a Worker-rewritten <title>
  const meta = document.createElement("meta");
  meta.setAttribute("name", "default-title");
  meta.setAttribute("content", "Math3d: Online 3d Graphing Calculator");
  document.head.appendChild(meta);

  try {
    const { queryClient } = await renderTestApp("/");
    await waitForAppReady(queryClient);
    expect(document.title).toBe("Math3d: Online 3d Graphing Calculator");
  } finally {
    meta.remove();
  }
});

test("names the 3D view after its scene and says where the objects are listed", async () => {
  const scene = await seedDb.withScene(new SceneBuilder().json());
  await renderTestApp(`/${scene.key}`);

  expect(
    await screen.findByRole("img", {
      name: `3D view of ${scene.title}. Its objects are listed in the Controls sidebar.`,
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Controls" })).toBeInTheDocument();
});

test("the 3D view of a scene with no title is called Untitled", async () => {
  await renderTestApp("/");

  expect(
    await screen.findByRole("img", { name: /^3D view of Untitled\./ }),
  ).toBeInTheDocument();
});

test("the sidebar holds placeholder rows until the first scene arrives, and keeps that scene while the next loads", async () => {
  const item = makeItem(MathItemType.Point);
  const scene = await seedDb.withSceneFromItems([item]);
  const nextScene = await seedDb.withScene(new SceneBuilder().json());
  const held: (() => void)[] = [];
  server.use(
    http.get(urls.scenes.detail, async () => {
      await new Promise<void>((resolve) => {
        held.push(resolve);
      });
      // Returning nothing falls through to the default handler.
    }),
  );
  const { router } = await renderTestApp(`/${scene.key}`);
  expect(screen.getByTestId("items-placeholder")).toBeInTheDocument();

  await waitFor(() => expect(held).toHaveLength(1));
  held[0]();
  await screen.findByText(item.properties.description);
  expect(screen.queryByTestId("items-placeholder")).toBeNull();

  await navigateTo(router, `/${nextScene.key}`);
  await waitFor(() => expect(held).toHaveLength(2));
  expect(screen.getByText(item.properties.description)).toBeInTheDocument();
});

const sceneControls = () =>
  screen.queryByRole("tablist", { name: "Scene controls" });

const answer = (status: number) => () =>
  HttpResponse.json({ detail: "boom" }, { status });

test("a 500 shows the failed card, not the error page", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  server.use(http.get(urls.scenes.detail, answer(500)));
  await renderTestApp(`/${scene.key}`);

  expect(
    await screen.findByRole("heading", { name: "Couldn’t load this scene." }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Report this bug" }),
  ).toBeInTheDocument();
  expect(sceneControls()).toBeNull();
  expect(Sentry.captureException).toHaveBeenCalledTimes(1);
});

test("a network failure shows the unreachable card", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  server.use(http.get(urls.scenes.detail, () => HttpResponse.error()));
  await renderTestApp(`/${scene.key}`);

  expect(
    await screen.findByRole("heading", { name: "Couldn’t reach Math3d." }),
  ).toBeVisible();
});

test("a 404 shows the not-found card at the same URL", async () => {
  stubKnotLoaderSupport();
  const { location } = await renderTestApp("/nonexistent-scene-key");

  expect(
    await screen.findByRole("heading", { name: "This scene doesn’t exist." }),
  ).toBeVisible();
  expect(location.current.pathname).toBe("/nonexistent-scene-key");
  expect(document.title).toBe("Scene not found | Math3d");
  expect(screen.getByTestId("scene")).toHaveAttribute(
    "data-renderer",
    "threejs",
  );
  // The empty scene behind the card is decoration, so it has no name.
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(Sentry.captureException).not.toHaveBeenCalled();
});

test("a 404 for a scene the old version has links to it there", async () => {
  server.use(
    http.get(urls.legacyScenes.detail, ({ params }) =>
      HttpResponse.json({ key: params.key, dehydrated: {} }),
    ),
  );
  await renderTestApp("/old-scene-key");

  expect(
    await screen.findByRole("heading", {
      name: "This scene only opens in an old version of Math3d.",
    }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Open in old version" }),
  ).toHaveAttribute("href", legacySceneUrl("old-scene-key"));
  expect(document.title).toBe("Scene unavailable | Math3d");
});

test("when asking about an old scene fails, the card doesn't say it doesn't exist", async () => {
  server.use(http.get(urls.legacyScenes.detail, answer(500), { once: true }));
  await renderTestApp("/nonexistent-scene-key");

  expect(
    await screen.findByRole("heading", { name: "Couldn’t load this scene." }),
  ).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("heading", { name: "This scene doesn’t exist." }),
  ).toBeVisible();
});

test("Try again keeps the card and focus, then focuses the title", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  let calls = 0;
  let release = () => {};
  server.use(
    http.get(urls.scenes.detail, async () => {
      calls += 1;
      if (calls === 2) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      // Returning nothing falls through to the default handler.
      return calls <= 2 ? answer(500)() : undefined;
    }),
  );
  await renderTestApp(`/${scene.key}`);
  const heading = () =>
    screen.getByRole("heading", { name: "Couldn’t load this scene." });
  const tryAgain = await screen.findByRole("button", { name: "Try again" });
  const first = heading();

  await user.click(tryAgain);
  await waitFor(() => expect(calls).toBe(2));
  expect(heading()).toBe(first);
  expect(tryAgain).toHaveFocus();

  // The failed retry re-renders the message, so it's announced again.
  act(() => release());
  await waitFor(() => expect(heading()).not.toBe(first));
  expect(tryAgain).toHaveFocus();

  await user.click(tryAgain);
  invariant(scene.title, "seeded scenes have titles");
  const title = await screen.findByRole("heading", { name: scene.title });
  await waitFor(() => expect(title).toHaveFocus());
});

test("from the Scenes drawer, a 404 keeps the drawer open and toasts; opening a scene that loads dismisses it", async () => {
  const current = await seedDb.withSceneFromItems([]);
  const missing = await seedDb.withExampleScene();
  const working = await seedDb.withExampleScene();
  server.use(
    http.get(urls.scenes.detail, ({ params }) =>
      params.key === missing.key ? answer(404)() : undefined,
    ),
  );
  await renderTestApp(`/${current.key}?overlay=scenes&list=examples`);
  const dialog = await screen.findByRole("dialog", { name: "Scenes" });

  await user.click(
    await within(dialog).findByRole("link", { name: missing.title }),
  );
  await expectToast("This scene doesn’t exist.");
  expect(screen.getByRole("dialog", { name: "Scenes" })).toBe(dialog);

  await user.click(within(dialog).getByRole("link", { name: working.title }));
  const region = screen.getByRole("region", { name: "Notifications" });
  await waitFor(() =>
    expect(within(region).queryByText("This scene doesn’t exist.")).toBeNull(),
  );
});

test("opening the Scenes drawer over the card doesn't toast", async () => {
  await renderTestApp("/nonexistent-scene-key");
  await screen.findByRole("heading", { name: "This scene doesn’t exist." });

  await user.click(screen.getByRole("button", { name: "Math3d, open scenes" }));

  await screen.findByRole("dialog", { name: "Scenes" });
  // The toast guard in setupTests fails this test if a toast was shown.
});

test("New scene from not-found loads the default scene and resets the tab title", async () => {
  document.title = "Math3d: Online 3d Graphing Calculator";
  const { location, store } = await renderTestApp("/nonexistent-scene-key");

  await user.click(await screen.findByRole("link", { name: "New scene" }));

  await waitFor(() => expect(location.current.pathname).toBe("/"));
  await waitFor(() => expect(store.getState().scene.loaded).toBe(true));
  expect(document.title).toBe("Math3d: Online 3d Graphing Calculator");
});

test("Says the scene will load once back online", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  onlineManager.setOnline(false);
  try {
    const { store } = await renderTestApp(`/${scene.key}`);
    expect(
      await screen.findByRole("heading", { name: "You’re offline." }),
    ).toBeInTheDocument();
    expect(sceneControls()).toBeNull();

    act(() => onlineManager.setOnline(true));

    await waitFor(() => expect(store.getState().scene.key).toBe(scene.key));
    expect(sceneControls()).not.toBeNull();
  } finally {
    onlineManager.setOnline(true);
  }
});

test("from an unsaved scene, the card goes back to it instead of a new scene", async () => {
  const { store, router, location } = await renderTestApp("/");
  await waitFor(() => expect(store.getState().scene.loaded).toBe(true));
  act(() => {
    store.dispatch(sceneSlice.actions.setTitle({ title: "My edits" }));
  });

  await navigateTo(router, "/nonexistent-scene-key");
  await screen.findByRole("heading", { name: "This scene doesn’t exist." });
  expect(screen.queryByRole("link", { name: "New scene" })).toBeNull();
  await user.click(screen.getByRole("link", { name: "Back to your scene" }));

  await waitFor(() => expect(location.current.pathname).toBe("/"));
  expect(store.getState().scene.title).toBe("My edits");
});

test("offline from the Scenes drawer toasts too", async () => {
  const scene = await seedDb.withSceneFromItems([]);
  onlineManager.setOnline(false);
  try {
    await renderTestApp(`/${scene.key}?overlay=scenes&list=examples`);
    await expectToast("You’re offline.");
  } finally {
    onlineManager.setOnline(true);
  }
});

describe("renderer", () => {
  test("an invalid ?renderer is logged, ignored and dropped from the URL", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { location } = await renderTestApp("/?renderer=mathbox");
    expect(await screen.findByTestId("scene")).toHaveAttribute(
      "data-renderer",
      "threejs",
    );
    expect(location.current.search).toBe("");
    expect(error).toHaveBeenCalledWith(
      'Invalid value "mathbox" for search parameter renderer',
    );
  });
});
