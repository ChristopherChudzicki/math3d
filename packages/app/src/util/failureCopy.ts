import { classifyFailure, isApiError } from "@math3d/api";

const DEFAULT_ERROR_COPY = "Something went wrong. Please try again later.";
const UNREACHABLE_COPY =
  "Couldn’t reach Math3d. Check your connection, or try again in a moment.";
// Only a scene body grows near the API's request-size cap.
const TOO_LARGE_COPY = "This scene is too large to save.";
// Creating a scene is the only thing the app does that the API limits.
const RATE_LIMITED_COPY =
  "You’ve saved a lot in a short time. Please try again later.";

/** What to tell the user when an action fails, for a toast or inline error. */
const failureMessage = (error: unknown): string => {
  if (isApiError(error, [413])) return TOO_LARGE_COPY;
  if (isApiError(error, [429])) return RATE_LIMITED_COPY;
  return classifyFailure(error) === "unreachable"
    ? UNREACHABLE_COPY
    : DEFAULT_ERROR_COPY;
};

export {
  DEFAULT_ERROR_COPY,
  UNREACHABLE_COPY,
  TOO_LARGE_COPY,
  RATE_LIMITED_COPY,
  failureMessage,
};
