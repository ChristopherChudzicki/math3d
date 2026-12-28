import createClient from "openapi-fetch";
import type { components, paths } from "@math3d/api/v1";
import { ReportedError } from "./errors.ts";
import { request } from "./request.ts";

type Schemas = components["schemas"];
type Account = Schemas["UserSchema"];
type Scene = Schemas["SceneSchema"];
type SceneList = Schemas["PagedMiniSceneSchema"];
export type SceneCreate = Schemas["SceneCreateSchema"];
export type ScenePatch = Schemas["ScenePatchSchema"];

export type Api = {
  apiUrl: string;
  accessToken: string;
};

const client = ({
  apiUrl,
  accessToken,
}: {
  apiUrl: string;
  accessToken?: string;
}) =>
  createClient<paths>({
    baseUrl: apiUrl,
    fetch: request,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });

/** In minutes or hours, rounded up. */
const roughly = (seconds: number): string =>
  seconds > 60 * 60
    ? `${Math.ceil(seconds / 60 / 60)} h`
    : `${Math.ceil(seconds / 60)} min`;

function refusal(response: Response, error: unknown): ReportedError {
  if (response.status === 401) {
    return new ReportedError(
      "Your sign-in is no longer valid. Run `math3d auth login` again.",
    );
  }
  const retryAfter = response.headers.get("Retry-After");
  if (response.status === 429 && retryAfter) {
    return new ReportedError(
      `Too many scenes were created from this address. Try again in about ${roughly(Number(retryAfter))}.`,
    );
  }
  return new ReportedError(
    `The server refused (${response.status}): ${JSON.stringify(error)}`,
  );
}

export async function createScene(api: Api, body: SceneCreate): Promise<Scene> {
  const { data, error, response } = await client(api).POST("/v1/scenes/", {
    body,
  });
  if (!data) throw refusal(response, error);
  return data;
}

export async function updateScene(
  api: Api,
  key: string,
  body: ScenePatch,
): Promise<Scene> {
  const { data, error, response } = await client(api).PATCH(
    "/v1/scenes/{key}/",
    { params: { path: { key } }, body },
  );
  if (!data) throw refusal(response, error);
  return data;
}

/** The account a token signs in to. A token of any scope may ask. */
export async function getAccount(api: Api): Promise<Account> {
  const { data, error, response } = await client(api).GET("/v1/me/");
  if (!data) throw refusal(response, error);
  return data;
}

/** A page of the signed-in account's scenes, most recently changed first. */
export async function listScenes(
  api: Api,
  query: { limit?: number; offset?: number },
): Promise<SceneList> {
  const { data, error, response } = await client(api).GET("/v1/me/scenes/", {
    params: { query },
  });
  if (!data) throw refusal(response, error);
  return data;
}

/** Any scene can be read by its key, with no sign-in. */
export async function getScene(apiUrl: string, key: string): Promise<Scene> {
  const { data, error, response } = await client({ apiUrl }).GET(
    "/v1/scenes/{key}/",
    { params: { path: { key } } },
  );
  if (!data) throw refusal(response, error);
  return data;
}
