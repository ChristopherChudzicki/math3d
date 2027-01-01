import type { components } from "./generated-v1";

type V1Schemas = components["schemas"];

export type Scene = V1Schemas["SceneSchema"];
export type SceneNotFound = V1Schemas["SceneNotFoundSchema"];
export type MiniScene = V1Schemas["MiniSceneSchema"];
export type PagedMiniSceneSchema = V1Schemas["PagedMiniSceneSchema"];
export type User = V1Schemas["UserSchema"];
export type SceneCreateSchema = V1Schemas["SceneCreateSchema"];
export type ScenePatchSchema = V1Schemas["ScenePatchSchema"];

export * from "./hooks/auth";
export * from "./hooks/scenes";
export { createV1Client, getCsrfToken, v1Client } from "./hooks/util";
export {
  isApiError,
  isApiFailure,
  isLegacyOnly,
  classifyFailure,
  recordEndpoint,
  refusedMath,
  ApiError,
  NetworkError,
} from "./util";
export type { FailureClass, RefusedMath } from "./util";
export type { MutationHookOptions, MutationMeta } from "./hooks/queryMeta";
