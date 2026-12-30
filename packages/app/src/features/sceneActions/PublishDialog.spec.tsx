import { expect, onTestFinished, test } from "vitest";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { server } from "@math3d/mock-api/node";
import { makeItem, seedDb, urls } from "@math3d/mock-api";
import { MathItemType as MIT } from "@math3d/mathitem-configs";
import type { Scene } from "@math3d/api";
import { actions } from "@/store/scene/state/scene.slice";
import { listDrafts } from "@/store/scene/drafts/storage";
import {
  act,
  fireEvent,
  countRequests,
  refuseMath,
  renderTestApp,
  screen,
  user,
  waitFor,
  within,
  writeSessionDraft,
} from "@/test_util";
import { navigateTo } from "@/test_util/routerTesting";

const renderOwnedScene = async (overrides: Partial<Scene> = {}) => {
  const me = await seedDb.withUser();
  const scene = await seedDb.withSceneFromItems([], {
    author: me.id,
    ...overrides,
  });
  return { scene, ...(await renderTestApp(`/${scene.key}`, { user: me })) };
};

const openDuplicate = async () => {
  await user.click(
    await screen.findByRole("button", { name: "More scene actions" }),
  );
  await user.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
  return screen.findByRole("dialog");
};

/** Holds scene POSTs until `release` is called, then fails them. */
const holdPosts = () => {
  const gate = Promise.withResolvers<void>();
  server.use(
    http.post(urls.scenes.create, async () => {
      await gate.promise;
      return HttpResponse.json({ detail: "late" }, { status: 500 });
    }),
  );
  return gate.resolve;
};

test("a titled scene publishes without asking for a title", async () => {
  const { scene, store } = await renderOwnedScene();

  await openDuplicate();

  await screen.findByRole("dialog", { name: "Scene saved!" });
  expect(store.getState().scene.title).toBe(`Copy of ${scene.title}`);
});

test("publishing an edited scene removes its draft", async () => {
  const { store } = await renderOwnedScene();
  await screen.findByRole("button", { name: "More scene actions" });
  act(() => {
    store.dispatch(actions.setTitle({ title: "Edited" }));
  });
  writeSessionDraft(store);
  expect(listDrafts()).toHaveLength(1);

  await openDuplicate();

  await screen.findByRole("dialog", { name: "Scene saved!" });
  expect(listDrafts()).toEqual([]);
});

test("a failed publish offers the title step to retry, leaving the scene as it was", async () => {
  server.use(
    http.post(urls.scenes.create, () =>
      HttpResponse.json({ detail: "boom" }, { status: 500 }),
    ),
  );
  const { scene, store } = await renderOwnedScene();

  const dialog = await openDuplicate();

  expect(
    await within(dialog).findByText(/something went wrong/i),
  ).toBeVisible();
  const title = within(dialog).getByLabelText("Title");
  expect(title).toHaveValue(`Copy of ${scene.title}`);
  await waitFor(() => expect(title).toHaveFocus());
  expect(store.getState().scene).toMatchObject({
    key: scene.key,
    title: scene.title,
  });
});

test("a publish refused for its math names the item and field, again on a retry", async () => {
  const me = await seedDb.withUser();
  const point = makeItem(MIT.Point, { description: "Apex" });
  const scene = await seedDb.withSceneFromItems([point], { author: me.id });
  server.use(http.post(urls.scenes.create, refuseMath([point.id, "coords"])));
  const posts = countRequests("POST", "/v1/scenes/");
  await renderTestApp(`/${scene.key}`, { user: me });
  const refused =
    "Couldn’t save. The math for Coordinates in object 1 (“Apex”) has a critical error. Fix it, then save again.";

  const dialog = await openDuplicate();
  expect(await within(dialog).findByText(refused)).toBeVisible();

  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(posts.count).toBe(2));
  expect(await within(dialog).findByText(refused)).toBeVisible();
});

test("a share refused for its math is worded as a share", async () => {
  const point = makeItem(MIT.Point, { description: "Apex" });
  const scene = await seedDb.withSceneFromItems([point]);
  server.use(http.post(urls.scenes.create, refuseMath([point.id, "coords"])));
  const { store } = await renderTestApp(`/${scene.key}`);
  await waitFor(() => expect(store.getState().scene.key).toBe(scene.key));
  // An unedited scene would share its own link, posting nothing.
  act(() => {
    store.dispatch(actions.setTitle({ title: "Edited" }));
  });

  await user.click(await screen.findByRole("button", { name: "Share" }));

  const dialog = await screen.findByRole("dialog", { name: "Share scene" });
  expect(
    await within(dialog).findByText(
      "Couldn’t share. The math for Coordinates in object 1 (“Apex”) has a critical error. Fix it, then share again.",
    ),
  ).toBeVisible();
});

test("while the publish is in flight, the dialog can't be closed", async () => {
  const release = holdPosts();
  const posts = countRequests("POST", "/v1/scenes/");
  await renderOwnedScene();

  const dialog = await openDuplicate();

  expect(within(dialog).getByText("Saving...")).toBeVisible();
  expect(posts.count).toBe(1);
  expect(within(dialog).queryByLabelText("Title")).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Close" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(dialog).toBeInTheDocument();
  release();
  expect(
    await within(dialog).findByText(/something went wrong/i),
  ).toBeVisible();
});

test("a copy of an untitled scene asks for a title, starting untitled", async () => {
  await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();

  const title = within(dialog).getByLabelText("Title");
  expect(title).toHaveValue("");
  expect(title).toHaveAttribute("placeholder", "Untitled");
  await waitFor(() => expect(title).toHaveFocus());
});

test("while a titled publish is in flight, the title step can be neither resubmitted nor closed", async () => {
  const release = holdPosts();
  const posts = countRequests("POST", "/v1/scenes/");
  await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  const save = within(dialog).getByRole("button", { name: "Save" });
  await user.click(save);

  await waitFor(() => expect(save).toHaveTextContent("Saving..."));
  // `loading`: inert but still focusable, so aria-disabled, not disabled.
  expect(save).toHaveAttribute("aria-disabled", "true");
  await user.click(save);
  await user.keyboard("{Enter}");
  expect(posts.count).toBe(1);
  expect(within(dialog).getByRole("button", { name: "Close" })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await user.keyboard("{Escape}");
  expect(dialog).toBeInTheDocument();
  release();
  expect(
    await within(dialog).findByText(/something went wrong/i),
  ).toBeVisible();
  expect(save).not.toHaveAttribute("aria-disabled");
  expect(save).toHaveTextContent("Save");
});

test("a double activation of the title step's Save publishes once", async () => {
  holdPosts();
  const posts = countRequests("POST", "/v1/scenes/");
  await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  const save = within(dialog).getByRole("button", { name: "Save" });
  // Microtasks run between the clicks, but no timer, as on a busy main thread.
  fireEvent.click(save);
  await act(() => Promise.resolve());
  fireEvent.click(save);

  await waitFor(() => expect(posts.count).toBeGreaterThan(0));
  await act(() => delay(50));
  expect(posts.count).toBe(1);
});

test("a blank title publishes the scene untitled", async () => {
  const { store } = await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  await user.type(within(dialog).getByLabelText("Title"), "   ");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await screen.findByRole("dialog", { name: "Scene saved!" });
  expect(store.getState().scene.title).toBe("");
});

test("publishing from the title step keeps one dialog and moves focus to Copy link", async () => {
  await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  await user.type(within(dialog).getByLabelText("Title"), "{Enter}");

  expect(await screen.findByRole("dialog", { name: "Scene saved!" })).toBe(
    dialog,
  );
  expect(
    within(dialog).getByRole("button", { name: "Copy link" }),
  ).toHaveFocus();
});

test("a padded title is published trimmed", async () => {
  const { store } = await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  await user.type(within(dialog).getByLabelText("Title"), "  Spaced  ");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await screen.findByRole("dialog", { name: "Scene saved!" });
  expect(store.getState().scene.title).toBe("Spaced");
});

test("a copy of a legacy scene is not legacy", async () => {
  const { store } = await renderOwnedScene({ isLegacy: true });
  await waitFor(() => expect(store.getState().scene.isLegacy).toBe(true));

  await openDuplicate();

  await screen.findByRole("dialog", { name: "Scene saved!" });
  expect(store.getState().scene.isLegacy).toBe(false);
});

test("loading another scene closes the dialog", async () => {
  const other = await seedDb.withSceneFromItems([]);
  const { router } = await renderOwnedScene({ title: "" });

  const dialog = await openDuplicate();
  await navigateTo(router, `/${other.key}`);

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

test("a publish that lands after another scene loads leaves the user there, and removes the draft it saved", async () => {
  const gate = Promise.withResolvers<void>();
  const landed = Promise.withResolvers<void>();
  server.use(
    http.post(urls.scenes.create, async () => {
      await gate.promise;
    }),
  );
  const onResponse = ({ request }: { request: Request }) => {
    if (request.method === "POST") landed.resolve();
  };
  server.events.on("response:mocked", onResponse);
  onTestFinished(() => {
    server.events.removeListener("response:mocked", onResponse);
  });
  const other = await seedDb.withSceneFromItems([]);
  const { router, store, location } = await renderOwnedScene();

  await screen.findByRole("button", { name: "More scene actions" });
  act(() => {
    store.dispatch(actions.setTitle({ title: "Edited" }));
  });

  await openDuplicate();
  await navigateTo(router, `/${other.key}`);
  await waitFor(() => expect(store.getState().scene.key).toBe(other.key));
  // Loading the other scene wrote the edited session's draft.
  expect(listDrafts()).toHaveLength(1);
  gate.resolve();
  await act(() => landed.promise);

  expect(location.current.pathname).toBe(`/${other.key}`);
  expect(store.getState().scene.key).toBe(other.key);
  await waitFor(() => expect(listDrafts()).toEqual([]));
});
