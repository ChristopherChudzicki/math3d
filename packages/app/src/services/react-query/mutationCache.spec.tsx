import React from "react";
import { expect, test } from "vitest";
import * as Sentry from "@sentry/react";
import { act, renderHook } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { NetworkError, type MutationMeta } from "@math3d/api";
import ToastHost from "@/ui/Toast/ToastHost";
import expectToast from "@/test_util/expectToast";
import { DEFAULT_ERROR_COPY, UNREACHABLE_COPY } from "@/util/failureCopy";
import { createMutationCache } from "./react-query";

const renderMutation = (
  meta?: MutationMeta,
  error: Error = new Error("boom"),
) => {
  const client = new QueryClient({ mutationCache: createMutationCache() });
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryClientProvider client={client}>
      {children}
      <ToastHost />
    </QueryClientProvider>
  );
  const { result } = renderHook(
    () =>
      useMutation({
        meta,
        mutationFn: async () => {
          throw error;
        },
      }),
    { wrapper },
  );
  return { result };
};

test("a failure toasts the default", async () => {
  const { result } = renderMutation();
  await act(() => result.current.mutateAsync().catch(() => {}));
  await expectToast(DEFAULT_ERROR_COPY);
});

test("an unreachable failure toasts the network copy", async () => {
  const { result } = renderMutation(
    undefined,
    new NetworkError("POST", "/v1/scenes/", new TypeError()),
  );
  await act(() => result.current.mutateAsync().catch(() => {}));
  await expectToast(UNREACHABLE_COPY);
});

test("an opted-out failure shows no toast but still reaches Sentry", async () => {
  const { result } = renderMutation({ errorToast: false });
  await act(() => result.current.mutateAsync().catch(() => {}));
  expect(Sentry.captureException).toHaveBeenCalledWith(
    expect.objectContaining({ message: "boom" }),
    expect.anything(),
  );
  // The toast guard in setupTests fails this test if a toast was shown.
});
