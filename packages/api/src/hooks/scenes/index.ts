import {
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import invariant from "tiny-invariant";
import type { components } from "../../generated-v1";
import { unwrap, v1Client } from "../util";
import { isApiError, LegacyOnlyError } from "../../util";
import type { MutationHookOptions } from "../queryMeta";

type Schemas = components["schemas"];
type SceneCreateSchema = Schemas["SceneCreateSchema"];
type ScenePatchSchema = Schemas["ScenePatchSchema"];

const detailKey = (key?: string) => ["scenes", "detail", String(key)];

const fetchScene = async (key: string) => {
  const params = { path: { key } };
  try {
    return await unwrap(v1Client.GET("/v1/scenes/{key}/", { params }));
  } catch (error) {
    if (!isApiError(error, [404])) throw error;
    // The old version of Math3d loads its scenes from this endpoint.
    try {
      await unwrap(v1Client.GET("/v1/legacy_scenes/{key}/", { params }));
    } catch (legacyError) {
      throw isApiError(legacyError, [404]) ? error : legacyError;
    }
    throw new LegacyOnlyError(error);
  }
};

/** `useScene`'s query, for use outside a component (e.g. `queryClient.query`). */
const sceneQueryOptions = (key?: string) =>
  queryOptions({
    queryKey: detailKey(key),
    queryFn: () => {
      invariant(key, "When useScene is enabled, key is required");
      return fetchScene(key);
    },
    // GET /v1/scenes/{key}/ is unauthenticated and serves every caller the
    // same body, so this cache survives a change of signed-in user. The key
    // comes from the URL, so a 404 is a bad link.
    meta: { sameForAllUsers: true, expectedErrors: [404] },
  });

const useScene = (
  key?: string,
  opts: {
    enabled?: boolean;
    staleTime?: number;
  } = {},
) => useQuery({ ...sceneQueryOptions(key), ...opts });

const meListKey = () => ["scenes", "me"];

const useInfiniteScenesMe = (
  {
    limit,
    offset,
    title,
    archived,
  }: {
    limit?: number;
    offset?: number;
    title?: string;
    archived?: boolean;
  } = {},
  opts?: { enabled?: boolean },
) => {
  return useInfiniteQuery({
    queryKey: [...meListKey(), { limit, offset, title, archived }],
    initialPageParam: offset ?? 0,
    queryFn: ({ pageParam }) =>
      unwrap(
        v1Client.GET("/v1/me/scenes/", {
          params: { query: { limit, offset: pageParam, title, archived } },
        }),
      ),
    getNextPageParam: (lastPage, allPages, lastPageParam) => {
      // Empty page => nothing more to load (also guards against an infinite
      // loop if a malformed `count` ever exceeds the returnable item total).
      if (lastPage.items.length === 0) return undefined;
      const loaded = (lastPageParam ?? 0) + lastPage.items.length;
      return loaded < lastPage.count ? loaded : undefined;
    },
    // A new filter keeps showing the previous results until its own arrive.
    placeholderData: keepPreviousData,
    // The session can expire while the list is open.
    meta: { expectedErrors: [401, 403] },
    ...opts,
  });
};

const examplesListKey = () => ["scenes", "examples"];

const useExampleScenes = ({ limit }: { limit?: number } = {}) => {
  return useQuery({
    queryKey: [...examplesListKey(), { limit }],
    queryFn: () =>
      unwrap(
        v1Client.GET("/v1/examples/scenes/", {
          params: { query: { limit } },
        }),
      ),
    // GET /v1/examples/scenes/ is unauthenticated and serves every caller the
    // same body, so this cache survives a change of signed-in user.
    meta: { sameForAllUsers: true },
  });
};

const useCreateScene = ({ meta }: MutationHookOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta,
    mutationFn: (data: SceneCreateSchema) =>
      unwrap(v1Client.POST("/v1/scenes/", { body: data })),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: meListKey(),
      });
    },
  });
};

const usePatchScene = ({ meta }: MutationHookOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta,
    mutationFn: ({ key, patch }: { key: string; patch: ScenePatchSchema }) =>
      unwrap(
        v1Client.PATCH("/v1/scenes/{key}/", {
          params: { path: { key } },
          body: patch,
        }),
      ),
    onSuccess: (data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: detailKey(vars.key),
      });
      // The scene may be an example, whose card shows its title and thumbnail.
      void queryClient.invalidateQueries({
        queryKey: examplesListKey(),
      });
      // Any patch bumps modified_date, which orders My Scenes. Returned so
      // mutateAsync resolves once the list reflects the change; it resolves at
      // once while the list isn't shown.
      return queryClient.invalidateQueries({
        queryKey: meListKey(),
      });
    },
  });
};

const useDestroyScene = ({ meta }: MutationHookOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta,
    mutationFn: (key: string) =>
      unwrap(
        v1Client.DELETE("/v1/scenes/{key}/", { params: { path: { key } } }),
      ),
    // Returned so mutateAsync resolves once the list reflects the deletion.
    onSuccess: () => {
      // Deleting a scene also removes it from the examples.
      void queryClient.invalidateQueries({
        queryKey: examplesListKey(),
      });
      return queryClient.invalidateQueries({
        queryKey: meListKey(),
      });
    },
  });
};

export {
  useInfiniteScenesMe,
  useExampleScenes,
  useCreateScene,
  useScene,
  sceneQueryOptions,
  usePatchScene,
  useDestroyScene,
};
