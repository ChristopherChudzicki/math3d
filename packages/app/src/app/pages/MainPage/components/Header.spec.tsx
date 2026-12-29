import { test, expect } from "vitest";
import { http } from "msw/http";
import { delay } from "msw/utils/delay";
import { server } from "@math3d/mock-api/node";
import { urls } from "@math3d/mock-api";
import invariant from "tiny-invariant";
import {
  renderTestApp,
  screen,
  user,
  waitFor,
  waitForAppReady,
  within,
} from "@/test_util";

test.each([
  {
    isAuthenticated: true,
    trigger: "Open User Menu",
    otherTrigger: "Open Menu",
    headerSignIn: false,
    items: [
      "My Scenes",
      "Examples",
      "Function Reference",
      "About",
      "Delete Account",
      "Sign out",
    ],
  },
  {
    isAuthenticated: false,
    trigger: "Open Menu",
    otherTrigger: "Open User Menu",
    headerSignIn: true,
    items: ["Sign in", "My Scenes", "Examples", "Function Reference", "About"],
  },
])(
  "the header offers the items for its auth status (authenticated=$isAuthenticated)",
  async ({ isAuthenticated, trigger, otherTrigger, headerSignIn, items }) => {
    const { queryClient } = await renderTestApp("", { isAuthenticated });
    // Item visibility is gated on the ["me"] auth query resolving, and the
    // header has no positive anchor for the absent state (e.g. "Sign in" is
    // simply absent when authenticated). Wait for auth to settle so these
    // presence/absence assertions aren't false-greens.
    await waitForAppReady(queryClient);

    // The avatar is the signed-in trigger and the hamburger every other state,
    // including the pending one waited out above.
    expect(screen.queryByRole("button", { name: otherTrigger })).toBeNull();
    expect(screen.queryAllByRole("button", { name: "Sign in" })).toHaveLength(
      headerSignIn ? 1 : 0,
    );

    await user.click(screen.getByRole("button", { name: trigger }));
    const menu = await screen.findByRole("menu", { name: trigger });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((el) => el.textContent),
    ).toEqual(items);
  },
);

test("while auth is loading, the menu doesn't offer Sign in", async () => {
  // A signed-in user whose ["me"] query hasn't answered yet: offering to sign
  // in would be the wrong guess.
  server.use(http.get(urls.auth.me, () => delay("infinite")));
  await renderTestApp("", { isAuthenticated: true });
  await user.click(await screen.findByRole("button", { name: "Open Menu" }));
  const menu = await screen.findByRole("menu", { name: "Open Menu" });
  expect(
    within(menu)
      .getAllByRole("menuitem")
      .map((el) => el.textContent),
  ).toEqual(["My Scenes", "Examples", "Function Reference", "About"]);
});

test("Login button opens the sign-in dialog", async () => {
  const { location } = await renderTestApp("", { isAuthenticated: false });
  const signin = await screen.findByRole("button", { name: "Sign in" });
  await user.click(signin);
  expect(location.current.search).toContain("signin");
});

test("About opens a dialog with the contact address, GitHub issues and privacy page", async () => {
  const { location } = await renderTestApp("", { isAuthenticated: false });
  await user.click(screen.getByRole("button", { name: "Open Menu" }));
  await user.click(await screen.findByRole("menuitem", { name: "About" }));
  expect(location.current.search).toContain("overlay=about");
  const dialog = await screen.findByRole("dialog", { name: "About Math3d" });
  const email = import.meta.env.VITE_CONTACT_EMAIL;
  expect(within(dialog).getByRole("link", { name: email })).toHaveAttribute(
    "href",
    `mailto:${email}`,
  );
  const issues = within(dialog).getByRole("link", {
    name: "Open an issue on GitHub",
  });
  expect(issues).toHaveAttribute("href", import.meta.env.VITE_ISSUE_URL);
  expect(issues).toHaveAttribute("target", "_blank");
  expect(issues).toHaveAttribute("rel", "noreferrer");
  const privacy = within(dialog).getByRole("link", { name: "Privacy policy" });
  expect(privacy).toHaveAttribute("href", "/app/privacy");
  expect(privacy).toHaveAttribute("target", "_blank");
});

test("the menu closes when auth settles and the trigger swaps", async () => {
  const me = Promise.withResolvers<void>();
  // Returning nothing falls through to the mock API's handler.
  server.use(
    http.get(urls.auth.me, async () => {
      await me.promise;
    }),
  );
  await renderTestApp("", { isAuthenticated: true });
  await user.click(await screen.findByRole("button", { name: "Open Menu" }));
  const menu = await screen.findByRole("menu", { name: "Open Menu" });

  me.resolve();

  await screen.findByRole("button", { name: "Open User Menu" });
  await waitFor(() => expect(menu).not.toBeInTheDocument());
  expect(screen.queryByRole("menu")).toBeNull();
});

test("Function Reference opens the reference page in a new tab", async () => {
  await renderTestApp("", { isAuthenticated: false });
  await user.click(screen.getByRole("button", { name: "Open Menu" }));
  const reference = await screen.findByRole("menuitem", {
    name: "Function Reference",
  });
  expect(reference).toHaveAttribute("href", "/app/help/reference");
  expect(reference).toHaveAttribute("target", "_blank");
});

test("the signed-in menu's items are grouped under the account's email", async () => {
  const { user: me } = await renderTestApp("", { isAuthenticated: true });
  invariant(me);
  await user.click(
    await screen.findByRole("button", { name: "Open User Menu" }),
  );

  const account = await screen.findByRole("group", { name: me.email });
  // All of the menu's items, none outside the group.
  expect(within(account).getAllByRole("menuitem")).toHaveLength(
    screen.getAllByRole("menuitem").length,
  );
});

test("Sign in in the menu opens the sign-in dialog", async () => {
  const { location } = await renderTestApp("", { isAuthenticated: false });
  await user.click(screen.getByRole("button", { name: "Open Menu" }));
  await user.click(await screen.findByRole("menuitem", { name: "Sign in" }));
  expect(location.current.search).toContain("signin");
});

test("Sign out opens logout overlay", async () => {
  const { location } = await renderTestApp("", { isAuthenticated: true });
  const button = await screen.findByRole("button", { name: "Open User Menu" });
  await user.click(button);
  const signout = await screen.findByRole("menuitem", { name: "Sign out" });
  await user.click(signout);
  expect(location.current.search).toContain("overlay=logout");
});

test("Delete Account opens the delete-account overlay", async () => {
  const { location } = await renderTestApp("", { isAuthenticated: true });
  const button = await screen.findByRole("button", { name: "Open User Menu" });
  await user.click(button);
  const deleteAccount = await screen.findByRole("menuitem", {
    name: "Delete Account",
  });
  await user.click(deleteAccount);
  expect(location.current.search).toContain("overlay=delete-account");
});

test.each([
  { isAuthenticated: true, list: "me" },
  { isAuthenticated: false, list: "examples" },
])(
  "the scenes button opens list=$list (authenticated=$isAuthenticated)",
  async ({ isAuthenticated, list }) => {
    const { location, queryClient } = await renderTestApp("", {
      isAuthenticated,
    });
    await waitForAppReady(queryClient);

    await user.click(
      screen.getByRole("button", { name: "Math3d, open scenes" }),
    );

    expect(location.current.search).toContain("overlay=scenes");
    expect(location.current.search).toContain(`list=${list}`);
  },
);

test.each([
  {
    isAuthenticated: true,
    trigger: "Open User Menu",
    item: "My Scenes",
    list: "me",
  },
  {
    isAuthenticated: false,
    trigger: "Open Menu",
    item: "Examples",
    list: "examples",
  },
])(
  "the $item menu item opens list=$list",
  async ({ isAuthenticated, trigger, item, list }) => {
    const { location } = await renderTestApp("", { isAuthenticated });
    await user.click(await screen.findByRole("button", { name: trigger }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
    expect(location.current.search).toContain("overlay=scenes");
    expect(location.current.search).toContain(`list=${list}`);
  },
);

test("closing the scenes dialog returns focus to the scenes button, even when a menu item opened it", async () => {
  await renderTestApp("", { isAuthenticated: true });
  await user.click(
    await screen.findByRole("button", { name: "Open User Menu" }),
  );
  await user.click(await screen.findByRole("menuitem", { name: "My Scenes" }));
  await screen.findByRole("dialog", { name: "Scenes" });

  await user.keyboard("{Escape}");

  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Math3d, open scenes" }),
    ).toHaveFocus(),
  );
});
