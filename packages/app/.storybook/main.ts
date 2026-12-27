import type { StorybookConfig } from "@storybook/react-vite";
import type { PluginOption } from "vite";

// The app's Content-Security-Policy would block Storybook's inline scripts.
const isCsp = (plugin: PluginOption) =>
  !!plugin &&
  typeof plugin === "object" &&
  "name" in plugin &&
  plugin.name === "math3d:csp";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-a11y", "storybook-addon-pseudo-states"],
  framework: "@storybook/react-vite",
  core: { disableTelemetry: true },
  // Storybook merges the app's vite.config.ts, so the @/ alias and CSS Modules
  // work.
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: (viteConfig.plugins ?? []).flat().filter((p) => !isCsp(p)),
  }),
};

export default config;
