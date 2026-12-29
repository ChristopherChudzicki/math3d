import {
  fireEvent,
  prettyDOM,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { act } from "react";
import user from "@testing-library/user-event";

import renderTestApp, { waitForAppReady } from "./renderTestApp";
import countRequests from "./countRequests";
import expectToast from "./expectToast";
import refuseMath from "./refuseMath";
import {
  SECOND_RENDERER,
  registerSecondRenderer,
  storeRendererPreference,
} from "./renderer";
import writeSessionDraft from "./sessionDraft";
import matchMediaQueries from "./matchMedia";

export * from "./test_util";
export {
  act,
  countRequests,
  expectToast,
  refuseMath,
  matchMediaQueries,
  fireEvent,
  prettyDOM,
  screen,
  user,
  waitFor,
  within,
  renderTestApp,
  SECOND_RENDERER,
  registerSecondRenderer,
  storeRendererPreference,
  waitForAppReady,
  writeSessionDraft,
};
