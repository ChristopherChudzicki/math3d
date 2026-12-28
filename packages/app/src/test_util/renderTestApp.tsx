import { waitFor } from "@testing-library/react";
import React from "react";
import { getStore } from "@/store/store";
import { takeSignInDraft } from "@/services/auth/signInDraft";

import type { QueryClient } from "@tanstack/react-query";
import { mockAuth, seedDb } from "@math3d/mock-api";
import type { User } from "@math3d/api";
import AppProviders from "@/app/AppProviders";
import { createAppRouter } from "@/app/router";
import { createQueryClient } from "@/services/react-query/react-query";
import { memoryHistory, renderRouter, testLocation } from "./routerTesting";

/**
 * Wait until the app has settled: no `[aria-busy="true"]` element remains, the
 * viewport's renderer has loaded, and the `["me"]` auth query is no longer
 * `pending`.
 *
 * Prefer awaiting a positive observable at the assertion instead — `findBy*`
 * (which is `getBy*` + `waitFor`) names what's missing when it times out. Use
 * this helper only for an **async-gated negative assertion** that has no
 * natural positive anchor to await first, e.g.:
 *
 *   await waitForAppReady(queryClient);
 *   expect(screen.queryByRole("dialog")).toBeNull();
 *
 * A bare `queryBy*` after a synchronous render can pass because nothing has
 * rendered *yet*, not because the app is correct; anchoring on "app ready"
 * before asserting absence prevents that false-green.
 */
export const waitForAppReady = async (queryClient: QueryClient) => {
  await waitFor(
    () => {
      const busy = document.querySelector(
        '[aria-busy="true"], [data-testid="renderer-loading"]',
      );
      if (busy !== null) {
        throw new Error("Some elements are still loading.");
      }
    },
    { timeout: 2000 },
  );
  await waitFor(
    () => {
      const meState = queryClient.getQueryState(["me"]);
      if (meState?.status === "pending") {
        throw new Error("User me query not yet resolved");
      }
    },
    { timeout: 3000 },
  );
};

/**
 * Render the app on a memory history at `url`.
 *
 * Resolves once the router's first load is done, which is before any data
 * arrives: waiting for data is co-located with assertions (`findBy*` /
 * explicit `waitFor`), not hoisted into setup. See {@link waitForAppReady} for
 * the one case (async-gated negative assertions) where an explicit settle is
 * still the right tool.
 */
const renderTestApp = async (
  url = "/",
  {
    isAuthenticated = false,
    user: seededUser,
  }: {
    isAuthenticated?: boolean;
    /** Sign in as this already-seeded user, e.g. to own a seeded scene. */
    user?: User;
  } = {},
) => {
  // As main.tsx boots: a draft saved before a sign-in redirect is restored here.
  const { pathname } = new URL(url, window.location.origin);
  const store = getStore({ preloadedState: takeSignInDraft(pathname) });
  // Disable retries so error-state behavior (e.g. a 404 surfacing) settles
  // immediately; the production client retries some statuses with backoff, which
  // would otherwise stall tests well past their timeouts.
  const queryClient = createQueryClient();
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    ...defaults,
    queries: { ...defaults.queries, retry: false },
  });

  const user = seededUser ?? (isAuthenticated ? await seedDb.withUser() : null);
  if (user) {
    // Set the mock API's current user to simulate session auth
    mockAuth.setCurrentUser(user.id);
  }

  const router = createAppRouter({ history: memoryHistory(url) });
  const result = await renderRouter(
    router,
    <React.StrictMode>
      <AppProviders queryClient={queryClient} store={store} router={router} />
    </React.StrictMode>,
  );

  const location = {
    get current() {
      return testLocation(router.state.location);
    },
  };

  return { result, store, location, user, router, queryClient };
};

export default renderTestApp;
