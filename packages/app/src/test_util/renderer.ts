import { onTestFinished } from "vitest";
import { RENDERERS, RENDERER_KEYS } from "@/services/renderer/renderers";
import type { Renderer } from "@/services/renderer/renderers";
import {
  RENDERER_PREFERENCE_KEY,
  resetRendererPreference,
} from "@/services/renderer/rendererPreference";

// The preference store reads localStorage once per reset, so a stored value
// must go through this helper to be seen.
const storeRendererPreference = (renderer: string): void => {
  localStorage.setItem(RENDERER_PREFERENCE_KEY, renderer);
  resetRendererPreference();
};

const SECOND_RENDERER = "second" as Renderer;

/**
 * Lists a second renderer until the test ends, to test choosing between them.
 * No page has a viewport for it, so render the component under test, not the
 * app.
 */
const registerSecondRenderer = (): void => {
  Object.assign(RENDERERS, {
    [SECOND_RENDERER]: {
      name: "Second",
      menuLabel: "Second (test)",
      description: "the second renderer",
    },
  });
  RENDERER_KEYS.push(SECOND_RENDERER);
  onTestFinished(() => {
    Reflect.deleteProperty(RENDERERS, SECOND_RENDERER);
    RENDERER_KEYS.pop();
  });
};

export { SECOND_RENDERER, registerSecondRenderer, storeRendererPreference };
