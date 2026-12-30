import "./globals.css";
// Import `@/services/sentry` here: its Sentry.init() side effect then runs before the
// rest of the app's modules evaluate, and before the first render.
import { traceRouter } from "@/services/sentry";

import React from "react";
import { createRoot } from "react-dom/client";
import math from "@math3d/custom-mathjs";
import { createQueryClient } from "@/services/react-query/react-query";

import AppRoutes from "@/app/AppProviders";
import { getStore } from "@/store/store";
import { createAppRouter } from "@/app/router";
import { startAnalytics } from "@/services/analytics";
import { DISPLAY_AUTH_FLOWS } from "@/config/displayAuthFlows";
import {
  discardSignInDraftOnPageRestore,
  takeSignInDraft,
} from "@/services/auth/signInDraft";

// @ts-expect-error Allow accessing math on window in dev for debugging
window.math = math;
// @ts-expect-error Expose feature flags for E2E test validation
window.__DISPLAY_AUTH_FLOWS__ = DISPLAY_AUTH_FLOWS;

discardSignInDraftOnPageRestore();

const prepare = async () => {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MSW === "true") {
    // eslint-disable-next-line import/no-extraneous-dependencies
    const { worker } = await import("@math3d/mock-api/browser");
    await worker.start();
  }
};

void prepare().then(() => {
  const container = document.getElementById("root");
  if (!container) {
    throw new Error("Could not find root container.");
  }
  const root = createRoot(container);

  const store = getStore({
    preloadedState: takeSignInDraft(window.location.pathname),
  });
  if (import.meta.env.DEV) {
    // @ts-expect-error Allow accessing store on widnow in dev for debugging
    window.store = store;
  }
  const queryClient = createQueryClient();

  const router = createAppRouter();
  traceRouter(router);
  startAnalytics(router);

  root.render(
    <React.StrictMode>
      <AppRoutes queryClient={queryClient} store={store} router={router} />
    </React.StrictMode>,
  );
});
