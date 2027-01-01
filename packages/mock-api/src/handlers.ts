import { http, HttpResponse } from "msw/http";
import type { MiniScene, PagedMiniSceneSchema, Scene, User } from "@math3d/api";
import db from "./db";
import type { SceneRecord } from "./factories";

type ErrorResponseBody = Record<string, string | string[]>;

/**
 * In the mock API, we simulate session auth by tracking the "logged in" user
 * via a module-level variable. The real app uses cookies, but MSW intercepts
 * don't have real cookie support, so this is the simplest approach for tests.
 */
let currentUserId: number | null = null;

export const mockAuth = {
  setCurrentUser: (userId: number | null) => {
    currentUserId = userId;
  },
};

type DbScene = Required<SceneRecord>;

/**
 * A stored scene as the detail endpoints return it: no `imageUrl`, which the
 * real API computes only for its list responses.
 */
const toScene = ({ imageUrl: _imageUrl, ...scene }: DbScene): Scene => scene;

const toMiniScene = (s: DbScene): MiniScene => ({
  title: s.title,
  key: s.key,
  author: s.author,
  archived: s.archived,
  createdDate: s.createdDate,
  modifiedDate: s.modifiedDate,
  imageUrl: s.imageUrl,
});

const getUser = () => {
  // Session-based auth: check module-level current user
  const id = currentUserId;
  if (id !== null) {
    const user = db.user.findFirst((q) => q.where({ id }));
    if (user) return user;
  }
  return false;
};

const BASE_URL =
  (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? "";

type NoParams = Record<string, never>;
export const urls = {
  scenes: {
    detail: `${BASE_URL}/v1/scenes/:key/`,
    create: `${BASE_URL}/v1/scenes/`,
    meList: `${BASE_URL}/v1/me/scenes/`,
    examplesList: `${BASE_URL}/v1/examples/scenes/`,
  },
  legacyScenes: {
    detail: `${BASE_URL}/v1/legacy_scenes/:key/`,
  },
  auth: {
    me: `${BASE_URL}/v1/me/`,
    // allauth headless endpoints
    session: `${BASE_URL}/_allauth/browser/v1/auth/session`,
  },
} as const;

export const handlers = [
  // v1: my scenes. The anonymous response is a 403, not Ninja's default 401:
  // main/api.py remaps AuthenticationError because session auth cannot send a
  // compliant WWW-Authenticate challenge.
  // Filters, orders and paginates as the real endpoint does.
  http.get<NoParams, ErrorResponseBody | PagedMiniSceneSchema>(
    urls.scenes.meList,
    async ({ request }) => {
      const user = getUser();
      if (!user) {
        return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
      }
      const params = new URL(request.url).searchParams;
      const title = params.get("title")?.toLowerCase();
      const archived = params.get("archived");
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? 100);

      const scenes = db.scene
        .findMany((q) =>
          q.where({
            author: user.id,
            title: (t) => !title || !!t?.toLowerCase().includes(title),
            archived: (a) => archived === null || String(a) === archived,
          }),
        )
        .sort(
          (a, b) => Date.parse(b.modifiedDate) - Date.parse(a.modifiedDate),
        );
      return HttpResponse.json({
        count: scenes.length,
        items: scenes.slice(offset, offset + limit).map(toMiniScene),
      });
    },
  ),
  // v1: the examples, in position order, paginated as the real endpoint does.
  http.get<NoParams, PagedMiniSceneSchema>(
    urls.scenes.examplesList,
    ({ request }) => {
      const params = new URL(request.url).searchParams;
      const offset = Number(params.get("offset") ?? 0);
      const limit = Number(params.get("limit") ?? 20);
      const scenes = db.exampleScene
        .findMany(undefined, { orderBy: { position: "asc" } })
        .map((e) => db.scene.findFirst((q) => q.where({ key: e.sceneKey })))
        .filter((s) => s !== undefined);
      return HttpResponse.json({
        count: scenes.length,
        items: scenes.slice(offset, offset + limit).map(toMiniScene),
      });
    },
  ),
  http.get<{ key: string }, null, ErrorResponseBody | Scene>(
    urls.scenes.detail,
    ({ params }) => {
      const { key } = params;
      if (typeof key !== "string") {
        throw new Error("key should be string");
      }
      const scene = db.scene.findFirst((q) => q.where({ key }));
      if (!scene) {
        // Ninja's default Http404 body.
        return HttpResponse.json({ detail: "Not Found" }, { status: 404 });
      }
      return HttpResponse.json(toScene(scene));
    },
  ),
  // The mock db doesn't store old scenes' original data; a test that needs it
  // overrides this.
  http.get(urls.legacyScenes.detail, () =>
    HttpResponse.json({ detail: "Not Found" }, { status: 404 }),
  ),
  http.post<NoParams, Scene, ErrorResponseBody | Scene>(
    urls.scenes.create,
    async ({ request }) => {
      const { title, items, itemOrder } = await request.json();
      if (typeof title !== "string") {
        throw new Error("title should be string");
      }
      if (!Array.isArray(items)) {
        throw new Error("items should be array");
      }
      if (!itemOrder) {
        throw new Error("itemOrder should be object");
      }
      const user = getUser();
      const sceneRecord = await db.scene.create({
        title,
        items,
        itemOrder,
        author: user ? user.id : null,
        isLegacy: false,
      });
      return HttpResponse.json(toScene(sceneRecord), { status: 201 });
    },
  ),
  http.patch<{ key: string }, Partial<Scene>, ErrorResponseBody | Scene>(
    urls.scenes.detail,
    async ({ params, request }) => {
      // As the real API: authentication, then existence, then ownership.
      const user = getUser();
      if (!user) {
        return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
      }
      const { key } = params;
      const scene = db.scene.findFirst((q) => q.where({ key }));
      if (!scene) {
        return HttpResponse.json({ detail: "Not Found" }, { status: 404 });
      }
      if (scene.author !== user.id) {
        return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
      }
      const { title, items, itemOrder, archived } = await request.json();
      const updated = await db.scene.update(scene, {
        strict: true,
        data(draft) {
          /* eslint-disable no-param-reassign */
          if (typeof title === "string") draft.title = title;
          if (items) draft.items = items;
          if (itemOrder) draft.itemOrder = itemOrder;
          if (typeof archived === "boolean") draft.archived = archived;
          draft.modifiedDate = new Date().toISOString();
          /* eslint-enable no-param-reassign */
        },
      });
      return HttpResponse.json(toScene(updated));
    },
  ),
  http.delete<{ key: string }, null, ErrorResponseBody | null>(
    urls.scenes.detail,
    ({ params }) => {
      // As the real API: authentication, then existence, then ownership.
      const user = getUser();
      if (!user) {
        return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
      }
      const { key } = params;
      const scene = db.scene.findFirst((q) => q.where({ key }));
      if (!scene) {
        return HttpResponse.json({ detail: "Not Found" }, { status: 404 });
      }
      if (scene.author !== user.id) {
        return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
      }
      db.scene.delete(scene);
      return new HttpResponse(null, { status: 204 });
    },
  ),
  // allauth sign-out. Its 401 confirms the session is gone; `useLogout` treats
  // it as success.
  http.delete(urls.auth.session, async () => {
    currentUserId = null;
    return HttpResponse.json({ status: 401 }, { status: 401 });
  }),
  // v1: delete own account (204 No Content; signs the user out)
  http.delete(urls.auth.me, async () => {
    if (!getUser()) {
      return HttpResponse.json({ detail: "Forbidden." }, { status: 403 });
    }
    currentUserId = null;
    return new HttpResponse(null, { status: 204 });
  }),
  // v1: current user (GET). `get_me` gates by hand (`auth=None`, `403: None`)
  // so the CSRF cookie is seeded before the gate — which also means the
  // anonymous 403 never reaches main/api.py's AuthenticationError handler and
  // so carries no body. Content-Length is spelled out to match Django's
  // CommonMiddleware: openapi-fetch keys on it to yield `error: undefined`
  // (without it, `""`), the shape useUserMe must survive.
  http.get<NoParams, ErrorResponseBody | User>(urls.auth.me, async () => {
    const user = getUser();
    if (!user) {
      return new HttpResponse(null, {
        status: 403,
        headers: {
          "content-length": "0",
          "content-type": "application/json",
        },
      });
    }
    return HttpResponse.json(
      {
        id: user.id,
        email: user.email,
      },
      { status: 200 },
    );
  }),
];
