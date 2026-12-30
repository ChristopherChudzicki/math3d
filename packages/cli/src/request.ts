import { UnreachableError } from "./errors.ts";

/** `fetch`, with a network failure reported as one line. */
export const request: typeof fetch = (input, init) =>
  fetch(input, init).catch((error: unknown) => {
    // Node's fetch puts the network error in `cause`, and a refused
    // connection there can have a code and no message.
    const cause = (
      error instanceof Error ? (error.cause ?? error) : error
    ) as NodeJS.ErrnoException;
    const url = input instanceof Request ? input.url : input;
    throw new UnreachableError(
      `Could not reach ${url}: ${cause.message || cause.code || "unknown error"}`,
    );
  });
