import { expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import * as Sentry from "@sentry/react";
import { ApiError } from "@math3d/api";
import {
  DEFAULT_ERROR_COPY,
  RATE_LIMITED_COPY,
  TOO_LARGE_COPY,
} from "@/util/failureCopy";
import useFormSubmit from "./useFormSubmit";

test("a non-API failure shows the generic message and is reported", async () => {
  const err = new Error("bug");
  const { result } = renderHook(() => useFormSubmit(() => Promise.reject(err)));

  await act(() => result.current.formProps.onFormSubmit({}));

  expect(result.current.error).toBe(DEFAULT_ERROR_COPY);
  expect(Sentry.captureException).toHaveBeenCalledWith(err);
});

test.each([
  { status: 413, says: "the scene is too large", copy: TOO_LARGE_COPY },
  { status: 429, says: "to save again later", copy: RATE_LIMITED_COPY },
])("a $status says $says", async ({ status, copy }) => {
  const err = new ApiError(status, {}, new Response(null, { status }));
  const { result } = renderHook(() => useFormSubmit(() => Promise.reject(err)));

  await act(() => result.current.formProps.onFormSubmit({}));

  expect(result.current.error).toBe(copy);
});
