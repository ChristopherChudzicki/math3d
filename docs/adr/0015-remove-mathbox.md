# 0015 — three.js as the only renderer

**Status:** Accepted

## Context

[ADR-0010](0010-three-js-default-renderer.md) made three.js the default
renderer and kept MathBox as an opt-in, labelled legacy: a fallback, and a
reference to compare against.

- `mathbox-react` needs a `three` older than 0.163, so the app carried two
  versions of it.
- It read math items from the store itself, so a change to what an item draws
  had to be made in two places.

## Decision

**MathBox is removed. three.js is the only renderer, and the app keeps the
structure for having several.**

- What stays: the renderer list (`services/renderer/renderers.ts`),
  `?renderer=`, the stored preference, the per-page viewport maps, the
  `ViewportSpec` boundary ([ADR-0009](0009-renderer-neutral-viewport-spec.md)),
  `ViewportShell`, the coverage-table type and the lint zones.
- The controls for choosing (the menu's "Renderer" group, the corner pill,
  the fallback's switch button) stay in the code and show nothing while one
  renderer is listed.
- `?renderer=mathbox` is invalid like any other unknown value: the editor
  drops it from the URL and draws the default, and `/app/frame/:sceneKey`
  marks the page failed. A stored `mathbox` preference reads as unset.

The rest of ADR-0010 stands: a valid `?renderer=` wins, then the stored
preference, then the default, and no renderer falls back to another by itself.

## Adding a renderer

1. Put its drawing code, and its library, in a workspace package
   `packages/renderer-<name>` that draws a `ViewportSpec`, and add the package
   to `packages/app/package.json`.
2. Give it a viewport in `features/viewport/<name>/`: a `ViewportShell`
   around one `React.lazy` of that package, fed by `useViewportSpec`, with a
   `coverage.ts`.
3. List it in `RENDERERS`. Typecheck then fails until `MainPage` and
   `FramePage` map it to its viewport.
4. In `packages/app/eslint.config.mjs`, add its folder to `RENDERER_DIRS`, its
   library to `rendererLibraries` and its package to `rendererPackages`.
5. Mock the package in `packages/app/src/setupTests.ts`, as
   `@math3d/renderer-three` is, and delete "offers nothing while there is one
   renderer" in `RendererMenuGroup.spec.tsx`, which then fails.
6. If it can draw where three.js can't, offer it in `RendererFallback` and
   reword three.js's `unsupportedMessage`.

## Consequences

- A browser with neither WebGPU nor WebGL2 gets a message and no way to draw
  the scene.
- A scene three.js fails to draw has no other renderer to try.
- MathBox's look is still the reference for sizes, tick placement and label
  offsets, because saved scenes were made for it. Comments that say "as
  MathBox does" mean the library, as math3d-react draws with it. `?oit=0` and
  `?gloss=0` stay for comparing with math3d-react.

## Alternatives considered

- **Collapse the renderer list into a direct import of three.js.** Less code
  today, but a second renderer would have to rebuild it.
