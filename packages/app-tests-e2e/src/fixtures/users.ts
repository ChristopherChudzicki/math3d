import { expect, test as base } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createV1Client } from "@math3d/api";
import type { Scene } from "@math3d/api";
import env from "@/env";
import { CHROMIUM_3D } from "@/projects";
import {
  authHeaders,
  createActiveUser,
  getSessionCookies,
  users,
} from "@/utils/api/auth";
import type { SessionCookies, UserIdentity } from "@/utils/api/auth";
import invariant from "tiny-invariant";

const TEST_SCENE_PREFIX = "[TEST-E2E-SCENE]";

type PrepareSceneOpts = {
  allowCleanup404: boolean;
};
type PrepareScene = (
  scene: Scene,
  opts?: Partial<PrepareSceneOpts>,
) => Promise<string>;

type WorkerFixtures = {
  workerUser: { identity: UserIdentity; cookies: SessionCookies };
};

type Fixtures = {
  user: UserIdentity | "static" | "worker" | null;
  /**
   * Create an active user, returning the identity and the session cookies
   * already minted for it.
   */
  createUser: (
    user: UserIdentity,
  ) => Promise<{ identity: UserIdentity; cookies: SessionCookies }>;
  sessionCookies: SessionCookies | null;
  page: Page;
  getPrepareScene: ({
    sessionCookies,
  }: {
    sessionCookies: SessionCookies | null;
  }) => PrepareScene;
  prepareScene: PrepareScene;
};

const test = base.extend<Fixtures, WorkerFixtures>({
  // Worker-scoped: one user per Playwright worker, shared across tests.
  workerUser: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const { identity, cookies, cleanup } = await createActiveUser();
      await use({ identity, cookies });
      await cleanup();
    },
    { scope: "worker" },
  ],

  user: null,
  // eslint-disable-next-line no-empty-pattern
  createUser: async ({}, use) => {
    const requests: Promise<{
      cleanup: () => Promise<void>;
    }>[] = [];
    const createUser: Fixtures["createUser"] = async (user) => {
      const request = createActiveUser(user);
      requests.push(request);
      const { identity, cookies } = await request;
      return { identity, cookies };
    };
    await use(createUser);
    const cleanups = await Promise.all(requests);
    await Promise.all(cleanups.map((r) => r.cleanup()));
  },
  /**
   * Session cookies for `user` fixture.
   */
  sessionCookies: async ({ user, workerUser, createUser }, use) => {
    let cookies: SessionCookies | null = null;
    if (user) {
      if (user === "static") {
        cookies = await getSessionCookies(users.static);
      } else if (user === "worker") {
        cookies = workerUser.cookies;
      } else {
        ({ cookies } = await createUser(user));
      }
    }
    await use(cookies);
  },
  /**
   * authenticated page for `user` fixture.
   */
  page: async (
    { page: basePage, browser, browserName, sessionCookies },
    use,
    testInfo,
  ) => {
    let page: Page;
    if (sessionCookies) {
      const apiUrl = new URL(env.TEST_API_URL);
      const appUrl = new URL(env.TEST_APP_URL);
      const context = await browser.newContext({
        storageState: {
          cookies: [
            {
              // sessionid scoped to API domain (Django's default, no SESSION_COOKIE_DOMAIN set)
              name: "sessionid",
              value: sessionCookies.sessionid,
              domain: apiUrl.hostname,
              path: "/",
              httpOnly: true,
              secure: false,
              sameSite: "Lax",
              expires: -1,
            },
            {
              // csrftoken on the parent domain so both the app and the API
              // subdomain can read it — an assumption about CSRF_COOKIE_DOMAIN
              // that the server never checks, since Django only compares the
              // cookie's value to the header. What proves the real cookie is
              // reachable is signin-enables-authenticated-writes.test.ts.
              name: "csrftoken",
              value: sessionCookies.csrftoken,
              domain: `.${appUrl.hostname}`,
              path: "/",
              httpOnly: false,
              secure: false,
              sameSite: "Lax",
              expires: -1,
            },
          ],
          origins: [],
        },
      });
      page = await context.newPage();
    } else {
      page = basePage;
    }
    // Decided by the project alone, so a test can't draw 3D outside the
    // project that caps how many scenes render at once.
    if (testInfo.project.name !== CHROMIUM_3D) {
      await page.addInitScript(() => {
        localStorage.setItem("disable3dScene", "true");
      });
    }
    // Firefox (159) crashes once `ariaLabelledByElements` has been read for one
    // element both in the page's world, as `toHaveJSProperty` does, and in
    // Playwright's isolated one, as locators do. Without it Playwright reads
    // `aria-labelledby`.
    if (browserName === "firefox") {
      await page.addInitScript(() => {
        Reflect.deleteProperty(Element.prototype, "ariaLabelledByElements");
      });
    }
    // Only production builds send a policy, so against the dev server this
    // checks nothing.
    const cspViolations: string[] = [];
    await page
      .context()
      .exposeBinding("reportCspViolation", (_source, v: string) => {
        cspViolations.push(v);
      });
    await page.context().addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        const sample = event.sample ? ` "${event.sample}"` : "";
        (
          window as unknown as { reportCspViolation: (v: string) => void }
        ).reportCspViolation(
          `${window.location.pathname}: ${event.effectiveDirective} blocked ${event.blockedURI}${sample} (${event.sourceFile}:${event.lineNumber})`,
        );
      });
    });
    await use(page);
    // Let violations already queued in the page reach the binding. The page
    // may be closed or mid-navigation by now.
    await page
      .evaluate(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, 0);
          }),
      )
      .catch(() => {});
    expect(cspViolations, "Content-Security-Policy violations").toEqual([]);
  },
  // eslint-disable-next-line no-empty-pattern
  getPrepareScene: async ({}, use) => {
    const cleanups: (() => Promise<void>)[] = [];
    const getPrepareScene: Fixtures["getPrepareScene"] = ({
      sessionCookies: cookies,
    }) => {
      const scenesApi = createV1Client({
        baseUrl: env.TEST_API_URL,
        headers: cookies ? authHeaders(cookies) : undefined,
      });
      const create: Fixtures["prepareScene"] = async (s, opts) => {
        const { allowCleanup404 = false } = opts ?? {};
        const title = cookies
          ? s.title
          : `${TEST_SCENE_PREFIX} ${s.title ?? "Untitled"}`;
        // The result is cast to a concrete shape to break an openapi-fetch +
        // tsc inference loop: returning `data.key` from this `Promise<string>`
        // -typed fixture feeds the contextual return type back into the generic
        // POST call, collapsing its result type to `never`. The cast severs
        // that loop (the underlying request types are still checked at the call).
        const { data, error, response } = (await scenesApi.POST("/v1/scenes/", {
          body: { ...s, title },
        })) as { data?: Scene; error?: unknown; response: Response };
        if (error || !data) {
          throw new Error(`Failed to create scene (status ${response.status})`);
        }
        const { key } = data;
        const cleanup = async () => {
          const { error: deleteError, response: deleteResponse } =
            (await scenesApi.DELETE("/v1/scenes/{key}/", {
              params: { path: { key } },
            })) as { error?: unknown; response: Response };
          if (deleteError) {
            if (deleteResponse.status === 404) {
              if (!allowCleanup404) {
                throw new Error(`Scene with key ${key} not found`);
              }
            } else {
              throw new Error(
                `Failed to delete scene ${key} (status ${deleteResponse.status})`,
              );
            }
          }
        };
        // A scene created signed out has no owner, so nobody may delete it.
        if (cookies) cleanups.push(cleanup);
        return key;
      };
      return create;
    };
    await use(getPrepareScene);
    await Promise.all(cleanups.map((f) => f()));
  },
  /**
   * pre-create scenes owned by `user` fixture.
   */
  prepareScene: async ({ user, sessionCookies, getPrepareScene }, use) => {
    invariant(
      user !== "static",
      "Static user should not create data during the e2e tests.",
    );
    const prepareScene = getPrepareScene({ sessionCookies });
    await use(prepareScene);
  },
});

export { test, users };
export type { Fixtures };
