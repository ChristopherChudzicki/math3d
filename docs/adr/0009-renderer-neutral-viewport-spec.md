# 0009 — A renderer-neutral viewport contract

**Status:** Accepted

## Context

The three.js renderer is its own workspace, and so can't import `app` at all.
It needs the scene as plain data.

## Decision

**A renderer draws from a `ViewportSpec` and reports back through
`ViewportHooks`, both types in `@math3d/viewport-spec`.**

- `@math3d/viewport-spec` holds types only (`ViewportSpec`, `ViewportHooks`,
  `GraphicSpec`, `CameraSpec`, `RGBA`, `Coords`, `AxesRange`): no runtime
  dependencies on `app`, React or any renderer.
- `ViewportSpec` is the axes' `range` and `scale`, the `camera` (a
  `CameraSpec` in view coordinates), a `cameraRevision`, an `orthographic`
  flag, the enabled `controls`, and the `graphics` as an `{ id, spec }` list
  in draw order.
- **`graphics` is in MathBox's draw order**: by each item's `zOrder`, which
  defaults to more opaque items first, then the item tree bottom to top with
  surfaces last (`useZOrders`). A renderer that draws the list in order with
  depth writes on gets MathBox's occlusion; the order is not in any
  `GraphicSpec`, so a graphic that only moves in the list keeps its spec.
- `ViewportHooks`: `onUnsupported(error)` when the renderer can't run in this
  browser; `onCameraMove(camera)` as the user moves the camera (the app
  decides when a move ends and what to write back); `onDrawn()`, once, after
  the first draw, which the app's loading indicator waits for; `onReady()`,
  once, when every graphic in the spec is drawn and nothing more will change
  without new input.
- `features/viewport/spec/` produces it: `useViewportSpec(host)` returns the
  spec, the reporter elements that fill `spec.graphics` (render them
  alongside the renderer), and the `onCameraMove` hook.
- **A spec field is a true quantity**, drawn as given by every renderer. A
  factor that only reproduces how MathBox reads a stored value, such as its
  circle points' 1.2 × `size`, is applied once, by name, in the spec
  producer.

### Ready and failed

- **The scene container (`data-testid="scene"`) says what drew and whether
  it settled:** `data-renderer`, and `data-scene-ready="true"` once
  settled. three.js sets it from `onReady` and adds `data-scene-error`
  (`unsupported`, or `error` after a render error) when it can't draw. Its
  canvas adds `data-backend` (`webgpu` or `webgl2`).
- three.js has settled when the animation frame after a draw has no redraw
  pending, once the `ResizeObserver` has reported
  (`renderer-three/src/settle.ts`); its first report can come frames after
  the first draw, and its resize redraws.
- Ready holds for one scene load; a late `onReady` from a replaced load is
  ignored (`shared/useLoadFlag.ts`).
- **`/app/frame/:sceneKey` draws with `?renderer=`, the default renderer
  without it**, and never reads the stored preference. A renderer marks the
  page failed when it can't draw, and an unknown `?renderer=` sets
  `data-scene-error="invalid-renderer"`; there is no automatic fallback. The
  OG worker and the default-image build send no parameter, so OG images
  follow the default.

### The camera

- **`cameraRevision` is the one signal to move the view.** When it changes,
  a renderer moves the view to `camera`; otherwise it leaves the user's view
  alone, even when `camera` changes identity.
  - `spec/useCameraWriteBack` bumps it when the stored camera changes, when
    the axes' range or scale changes, and when a move that went somewhere
    ends with `updateOnDrag` off (the stored camera is then unchanged, so
    nothing else in the spec would change).
  - Why not a new `camera` object: snap-back would hinge on identity, which a
    value comparison or a spec copy silently loses, and the loss would show
    only in the rare scenes with `updateOnDrag` off.
- **Move-end timing and write-back are the app's.** A move ends 200 ms after
  the last pointer release or wheel on `host` with no pointer down; then the
  last `onCameraMove` is written to the camera item or, with `updateOnDrag`
  off, the view snaps back.
- **Orthographic keeps position + target.** It shows, at the target, what
  the 60° perspective view shows there: visible height
  2 × |position − target| × tan(30°). A renderer that zooms it by a factor
  (three.js's `OrbitControls` does) reports the zoom as distance, and nothing
  behind the stored position is clipped (three.js gets this from a near plane
  far behind the camera).
- Coverage tables, one per renderer, live in `app`
  (`features/viewport/<renderer>/coverage.ts`).

### The renderer list

`services/renderer/renderers.ts` lists the renderers, today only `threejs`
(`DEFAULT_RENDERER`, [ADR-0015](0015-remove-mathbox.md)), each with its
library name, menu label and pill description. The keys are the `?renderer=`
values and the stored preference. The account menu's "Renderer" radio group
(`RendererMenuGroup`) shows once two are listed, `RendererPill` names a
renderer that isn't the default, and `RendererFallback` offers the default
when another can't draw. The shared tier can't import viewports, so
`MainPage` and `FramePage` map each key to its viewport in a
`Record<Renderer, …>`, which fails typecheck until a new key has one.

A renderer's library loads on first use, so the main bundle doesn't carry it:
its viewport (`three/ThreeViewport`) is a shell around one `React.lazy`,
inside `shared/ViewportShell`.

### `@math3d/renderer-three`

The three.js renderer is the `packages/renderer-three` workspace, the only
one that depends on `three`. It exports a React `Viewport`
taking a `ViewportSpec`, `ViewportHooks`, `forceWebGL` and `transparency`,
and is built on `WebGPURenderer` (`three/webgpu`), which falls back to WebGL2
by itself.

- A graphic kind plugs in as a builder in `graphics/builders.ts`;
  `syncGraphics` adds, updates and disposes graphics by `id`. Each item's
  `Group` gets its place in the list as `renderOrder`, which three sorts on
  before its parts' own `renderOrder`; builders never see it.
- `Viewport` rethrows what a frame or resize throws, so the error boundary
  sees it.
- Frames draw on change, but three's own animation-frame loop runs from the
  first frame until disposal. A change made inside an animation-frame callback
  shares a draw with one made in the next frame, so `useFrameTicks` ticks in a
  task after the frame.
- The camera is `camera.ts`'s `ViewCamera`: three's `OrbitControls` (no
  damping, so redraws stop when the user does) on a `PerspectiveCamera` or a
  true `OrthographicCamera`.
- Its Vitest project runs in Node, so it tests pure code only.

#### Drawing marks

A graphic's `object` holds math coordinates under a non-uniformly scaled
parent, so anything sized in pixels is built in the shader, in view space:

- **Pixel sizes are MathBox's.** `shader/viewUnits.ts` gives the view units
  one CSS pixel spans at view depth 1 (MathBox's `worldUnit`). A width or
  arrowhead is that size in view space: exact at one view unit from the camera,
  smaller farther away in perspective, and the same in orthographic as in the
  perspective view it replaces.
- **Every stroke is a `Stroke`** (`stroke/Stroke.ts`), a port of MathBox's
  line and arrow shaders: lines, vectors, curves, vector fields, axes and
  grids. Ticks are `Ticks` (`stroke/Ticks.ts`): the same
  line shader, its ends placed 10 px apart in view space around each tick.
- **Every triangle mesh is a `TriangleMesh`** (`mesh/TriangleMesh.ts`), drawn
  with a port of MathBox's surface shading, gamma step included. It takes
  per-vertex RGBA, and normals in its own coordinates that the normal matrix
  carries through the axes' scale. A surface whose color is a map of a value
  that wraps (`SurfaceSpec.mapColor` with `periodic`) sends that value
  instead, as a point on the unit circle (`mapValue`), and its shader looks
  the map up per pixel at the interpolated point's angle, so a wrap blends
  the short way round. One whose value doesn't wrap sends the value, clamped to
  [0, 1], and a weight beside its vertex colors; its shader looks the map up per
  pixel, fading to the vertex colors where the value changes along an edge by
  enough to be a jump (`mesh/mappedValue.ts`). A surface's triangles wind as
  MathBox's do: under the `ordered` model three draws a translucent mesh's back
  faces first, so winding decides how it overlaps itself.
- **A surface's gridlines are drawn by its own shader**, not as strokes. A
  fragment near an even step of its (u, v) composites a line over its lit
  color, as wide as a stroke of the grid's width at that depth. The line is
  part of the surface's fragment, so OIT never averages it with the surface,
  and it needs no depth offset. A surface at opacity 0 still draws its lines.
  A surface none of whose triangles has area (it ignores a parameter, say, or
  is a function of u + v sampled at equal steps) has no pixels to draw them
  on, so it strokes every gridline in the grid's color, at the surface's
  `zBias` plus 5 (MathBox's gridlines take 5 outright). Translucent lines
  that coincide compound, so a collapsed surface reads darker. A
  surface with nearly no area (a sliver, or a domain of nearly zero width)
  keeps its shader lines, so a strip thinner than a pixel draws faintly.
- **An implicit surface is meshed on the CPU** (`graphics/implicit.ts`), so
  it draws on WebGL2 too. The equation is sampled once on a grid of `samples`
  cells per axis, 128 at most, then meshed by marching cubes with shared
  vertices and the grid's gradient as normals.
  - Marching cubes, not surface nets: marching cubes keeps creases and cone
    points that surface nets round off or bridge, and ends a surface exactly
    on the domain's faces with no padding or clipping.
  - Sampling is nearly all the cost, so a spec with the same `value`,
    `domain` and `samples` as the one drawn is not sampled again.
  - Triangles wind counterclockwise seen from where `value` is positive, so
    under the `ordered` model which side of a translucent surface shows through
    depends on the equation's sign.
- **Every point is a `Discs`** (`point/Discs.ts`), MathBox's circle point:
  a disc `size` across at view depth 1 with a one-pixel antialiased rim.
  Like MathBox it draws all fills, then all rims, so a rim's depth write never
  hides a farther disc.
- **`zBias` and `zIndex` go through `shader/depthStyle.ts`**, whatever the
  mark. `zBias` reproduces MathBox's under its perspective camera, stated as
  a change in view depth so it is the same on WebGPU and WebGL2 and in both
  projections; MathBox's own orthographic (a dolly) lets any `zBias` win
  outright. Among translucent items, the `oit` transparency uses a fixed
  step per unit of `zBias` instead and ignores `zIndex`, and `blend`
  ignores both (Transparency, below).
- **Colors are output unconverted** (`outputColorSpace` is linear and
  `ColorManagement` is off), so they blend in sRGB as MathBox's do. three's
  default pipeline blends in linear space, which lightens every translucent
  mark. The OIT pass's targets hold the same unconverted values.
- **Every label is a `Labels`** (`label/Labels.ts`), MathBox's `<Label>`:
  line, vector, point, axis and tick labels. 16 px `sans-serif` with a 2 px
  white outline, no LaTeX (MathBox has none).
  Unlike a stroke, it keeps its pixel size at any depth (MathBox's
  `attach.depth` is 0), so its quad is laid out in screen pixels around its
  projected anchor. All labels share one canvas atlas, drawn at the device
  pixel ratio and redrawn when the ratio changes.
- **Label offsets are on-screen CSS pixels** to the label's center. To match
  MathBox, a builder passes where a MathBox `<Label offset>` `[x, y]` lands,
  `[2x/3, 2y/3 − 8/3]`, rounded: MathBox scales the offset with its 24 px
  glyph atlas and draws its text 4 atlas px below each sprite's center.

`features/viewport/three/ThreeViewport` is the app's glue: it collects the
spec with `useViewportSpec` and loads the package through its one
`React.lazy`, so its `three` ships only in that lazy chunk. It
renders inside `shared/ViewportShell` (scene container, error boundary,
`Suspense`). A
`no-restricted-imports` group bans static imports of
`@math3d/renderer-three` everywhere in `app` (the rule doesn't check
`import()`). jsdom tests get a stand-in from `setupTests.ts`.

#### Surface shading

Two looks for shaded surfaces, chosen per `ThreeScene` (`Viewport`'s
`shading`; the app passes `matte` for `?gloss=0`):

- **`glossy`, the default**: Burley diffuse and an untinted GGX highlight
  (roughness 0.35) under ambient 0.6 and a key light of 0.4, applied to the
  sRGB color as given. `mesh/meshMaterial.ts` ports it from Use.GPU's
  default lit material, under Use.GPU's lit-material lights as math3d
  configured them.
- **`matte`**: MathBox's look, for comparison captures against math3d.org.
- Both use MathBox's light direction and facing test, and clamp the shaded
  color to 1, as the unorm targets do: OIT accumulates in half float, where a
  color above 1 would brighten the blend of every translucent layer at that
  pixel.
- Only shaded surfaces differ.

A surface's gridlines differ in both looks. MathBox draws them in one flat
color, math3d-react's darkened tint of the surface (or grey on a color
map), which vanishes where shading brings the surface to about the same
brightness. Here a line is the lit surface color, darkened on a surface
whose color is light and lightened on one whose color is dark (lightness
about L\* 38, counting the background behind a translucent one), so it
stays visible however the surface is lit and keeps one shade along its
length. The grid color's alpha still applies; its RGB colors only the
gridlines a surface with no area strokes.

#### Transparency

Three choices, made per `ThreeScene` (`Viewport`'s `transparency`; the app
passes `blend` for `?oit=blend` and `ordered` for `?oit=0`):

- **`oit`, the default**: order-independent, with the nearest translucent
  layer exact. Opaque marks draw first; labels and opaque points' rims, whose
  alpha only antialiases them, blend over those in the spec's order and write
  depth; every translucent fragment in front of that depth is then
  composited, whatever the order, in two draws:
  - The first draws only the marks that accumulate (a three.js object layer
    of their own) and keeps each pixel's nearest translucent depth: the
    least record there, a fragment's record being its depth from the eye
    moved by its `zBias` (below).
  - The second splits each translucent fragment's alpha between a front layer
    and a blend: a fragment at the nearest depth goes wholly to the front,
    a fragment `ZONE` (below) or more behind it wholly to the blend, and
    the two parts multiply back to its alpha. The blend is weighted,
    blended OIT (McGuire and Bavoil): a fragment's share falls with its depth
    relative to the scene (`NEARNESS_GAIN`). The front layer composites over
    the blend at its own alpha. The idea is hybrid transparency (Maule,
    Comba, Torchelsen and Bastos, I3D 2013), with a core of one layer and
    McGuire and Bavoil's weighted blend as the tail.
  - So a layer whose opacity nears 1 hides what is behind it as an opaque one
    does, and two layers composite exactly, whatever their alphas. In the
    front layer a fragment's color weight falls by e⁸ every 0.001 scene radii
    behind the nearest depth (`FRONT_SHARPNESS`), so the nearer color wins,
    but never below 1 minus the nearest fragment's alpha, which the first
    draw also records: the weight an over-composite gives the layer behind,
    at which any split of a fragment's alpha composites alike. The
    exceptions: two layers within about 0.0001 scene
    radii of each other behind a 0.5 layer, more behind a more opaque one,
    where the weight is still above its floor (behind a nearly opaque layer
    the floor is near 0, 10⁻⁴ at least, which a half float holds, and the
    nearer color wins across the zone); and three or more layers within a
    zone, where the ones behind the nearest weigh alike, so the line where
    three translucent surfaces meet measured about 13 pixels wide at
    2000×1400.
  - The zone is 0.004 scene radii (`ZONE`). One surface's own triangles,
    each extended to a pixel's center, disagree by up to a share of a pixel,
    much more at a grazing angle, and a thinner zone sends part of the
    fragment to the blend, which shows as light dots along the mesh's edges.
    Two items drawn on one shape with different meshes, as math3d's washer
    and shell examples draw a slice on a solid, disagree by a fixed distance
    in the scene, so a zone sized in pixels stripes them when zoomed in. At
    2000×1400 in a default view, two items at opacity 0.75 crossing at about
    3° as drawn, or touching along a line, show a line about 2 pixels wide,
    and zoomed in the line widens with the zoom.
  - A translucent item's order against other translucent items uses a fixed
    step for its `zBias`, while its occlusion by opaque marks uses MathBox's
    move, since it is depth-tested against them on the clip depth
    `projectWithDepthStyle` returns, as every mark is in MathBox. Each unit of
    `zBias` moves the record a zone (0.004 scene radii) toward the viewer, up
    to 2 units either way (`BIAS_CAP`); the blend's weight uses the true
    depth. So a coincident item one unit behind lies wholly in the blend, and
    the biased one composites over it exactly at any zoom, a bias of 2 over a
    bias of 1. A `zBias` under 1 moves the record less than a zone, which
    splits a coincident item behind it between the front layer and the blend
    (Not taken, below). The step also lifts the biased item over a translucent
    one less than a step in front of it along the line of sight. Where an
    opaque mark hides the biased item, its record still sends translucent
    layers less than a step in front of it partly to the blend, so two of them
    in front of the mark mix. The cap bounds the lift at 0.008 scene radii
    over an unbiased item, twice that between items at opposite caps. A curve
    on a coarse surface whose mesh sags further from it than its bias lifts it
    mixes or sinks in places. Biases at or past ±2 tie in the record and mix
    evenly, as a no-area surface's stroked gridlines (its `zBias` plus 5) do
    on a translucent item whose own `zBias` is 2 or more. `zIndex` pulls depth
    almost to the camera; in the composite it would put a far item in front of
    everything, so the record ignores it.
- **`blend`**: the weighted blend alone, in one draw. Layers average by a
  depth weight that ignores how opaque the front one is, so a surface at
  opacity 0.99999 still shows what is behind it, and ignores `zBias`. It
  costs less (below), which is why it stays selectable.
- **`ordered`**: MathBox's way, for like-for-like comparison. Every material
  blends and writes depth, in the spec's order, with three's back-then-front
  draw of translucent meshes whose triangles face both ways.
- **The nearest depth is kept in a depth buffer of its own**, a 32-bit
  float one, one sample per pixel. The first draw writes each fragment's
  record as its depth (three's `mrt` output `depth`), turning on depth
  writes for its marks alone, so each pixel's depth buffer keeps the record
  of the nearest translucent fragment at its center, and a one-channel
  half-float color attachment keeps that fragment's alpha. The main draw
  computes the same value from the same nodes and compares. The two shaders
  may round differently, so the nearest fragment finds itself a rounding
  error behind the nearest depth. A float is precise to about 10⁻⁷ of its
  value, so the record is precise to about 10⁻⁷ of a layer's distance from
  the eye. Within about 10³ scene radii of the eye that is finer than the
  weight's e⁸ step (0.001 scene radii), and the split's smoothstep, flat at
  the nearest depth, takes under 0.2% of the nearest fragment's front
  share. An orthographic view draws behind the camera too,
  so its eye sits at the scene's point farthest behind the camera, when any
  of the scene lies behind it. A translucent layer behind the camera and
  outside the scene's radius (half the axes box's diagonal, which items can
  exceed) records 0, so two such layers average.
  - One sample, not the main draw's four: WebGL2 can't read a multisampled
    depth buffer per sample, and a fragment's depth is computed at the
    pixel's center whichever samples it covers. Where a surface covers part
    of a pixel but not its center, it is compared with what covers the
    center, or goes to the front layer if nothing translucent does.
- **Not taken**, for `oit`:
  - A thinner zone, 0.001 scene radii, between fragments of different items,
    which takes an item id per fragment in the first draw: the line where
    three translucent surfaces meet measured about a third as wide, for
    about 180 lines of source and tests.
  - A split that keeps a fragment wholly in front for the first quarter of
    the zone: the line where three translucent surfaces meet measured 18
    pixels wide against 13, and single pixels along a nearly opaque
    surface's silhouette drew a little less covered, too few and too faint
    to see.
  - A `zBias` step smaller than a zone: it splits the item behind a
    coincident one between the front layer and the blend, whose part mixes
    with any layer further behind instead of lying over it, and edge pixels
    composite after their samples are averaged, so the pair shows faint
    unevenness and dashes along its edges.
  - A zone sized by each mesh's chord sag, which also takes an item id per
    fragment: where three surfaces start from one corner, a red strip up to
    49 pixels wide remained.
  - A front weight that falls by e⁸ per zone, 4× more slowly: a surface
    crossing itself at a shallow angle drew a 13-pixel line against 4. The
    faster fall-off in turn stripes two items drawn on one shape faintly
    where their meshes disagree, which the slower one mixes evenly.
  - A weight floored at a fragment's own 1 - alpha, not the nearest one's:
    a 0.75 layer shows through a nearly opaque one in front of it.
  - MathBox's `zBias` move in the composite: it grows with the square of the
    distance, so it fails to order coincident items close up, and far out
    lifts an item over a translucent one well in front of it.
  - A blended 32-bit float record: it needs `float32-blendable` (WebGPU) or
    `EXT_float_blend` (WebGL2), and a fallback.
  - A half-float record of depth relative to the view, linear or
    logarithmic: precise only around the camera's target.
- **The OIT pass is ours**: three's addon
  (`three/addons/tsl/display/OITPassNode`) has no exact front layer, and on
  WebGL2 it doesn't antialias:
  - The addon draws into two render targets that share a depth texture.
    WebGL2 can't multisample that, so there the addon turns MSAA off for the
    whole scene (`OITPassNode.setup()`), and math3d's gridlines, under a
    device pixel wide a few units from the camera, break into dots.
  - `OitFrame` keeps the scene's color, the weighted sum, the coverage and,
    for `oit`, the front layer in one target's attachments, over one depth
    buffer, and draws the scene once into them. Nothing is shared, so MSAA
    stays on. Each material's shader writes the attachments that are its own
    (`accumulates` in `shader/material.ts` decides, inside the pass's
    outputs).
  - For `blend`, on WebGPU, it draws what the addon draws, to within 2/255 a
    channel, so one pass serves both backends.
  - For `blend`, the way back is in commit `2ac84d77` (#1479): its `OitFrame`,
    which wraps `oitPass(scene, camera)` in a `RenderPipeline` with the weight
    as its `weightNode`, and the two things `ThreeScene` did for it, the
    renderer's `outputBufferType: UnsignedByteType` and the `oit.resized()`
    call behind its draw-twice workaround. The addon accumulates the same ones
    of this renderer's materials as `accumulates` does, so they stay;
    `accumulatingLast` goes.
- **Cost**, on the one GPU it is measured on (an M1 Pro):
  - On WebGL2 `blend` takes about twice the frame time of `ordered` (8 ms
    against 4 ms at 2200×1420), by inference mostly clearing and resolving
    multisampled attachments.
  - With translucent marks, `oit` draws them a second time and adds
    attachments: 1.3 to 1.6 times `blend`'s frame time on WebGL2 at
    2000×1400, and 1.5 to 1.7 times on WebGPU, where `blend` takes under
    1 ms.
  - With no mark that accumulates, `OitFrame` skips its targets and draws
    straight to the canvas, at no more than `ordered` costs. On WebGL2 its
    antialiased edges can differ from the composite's by one level, and the
    first switch between the two paths compiles each material once more.
  - Its targets take 51 bytes a pixel more GPU memory than `blend`'s with 4
    samples, about 140 MB at 2000×1400 and roughly 3× that at 4K.
  - From a cold start under SwiftShader WebGL2, a scene with translucent marks
    reaches `data-scene-ready` about 1.1 s later than with `blend` (4.14 s
    against 3.07 s, the median at 1000×700). Weaker GPUs and the Chrome where
    OG images render are not measured.
- **Where the pass can't run, `ThreeScene` draws `ordered`** whatever was
  asked, and says why once on the console (`OitFrame.obstacle`): on WebGL2
  without `OES_draw_buffers_indexed` or `EXT_color_buffer_float`, or with
  `WEBGL_multisampled_render_to_texture` (a path of three's that the pass's
  multi-attachment targets are untested on), and in WebGPU's compatibility
  mode. Without per-attachment blending three blends every attachment as the
  material does, and translucent marks vanish.
- **`shader/material.ts` alone sets blending and depth flags.** A mark
  states what its alpha is for (`opaque`, `translucent`, or `edges`) and
  whether its triangles all face one way; `sharedMaterial` turns that and
  the model into `transparent`, `blending`, `depthWrite`, `side` and
  `forceSinglePass`, and caches the material.
- **three never sorts by depth.** `ThreeScene` replaces both of three's sort
  functions with the spec's order, then part order. `OitFrame` puts
  accumulating marks after the rest (`drawOrder.ts`), so they test against
  complete depth.

### Folders and lint zones

`features/viewport/` holds one folder per renderer plus `shared/` and `spec/`,
with zones written by hand in `packages/app/.eslintrc.cjs`:

- `shared/` is imported by the renderers and `spec/`; it imports none of
  them.
- `spec/` reads the store and MathScope and produces specs; it imports no
  renderer, and any renderer may import it. **A spec field is in math-item
  terms only** (evaluated positions, RGBA colors, sample callbacks), never a
  renderer prop, so the specs are testable under jsdom and survive a renderer
  swap. Tick and gridline values count as math-item terms: `spec/ticks.ts`
  (MathBox's `linear`) computes them into `AxisSpec` and `GridSpec`, and
  each renderer formats tick labels itself.
- No file in `app` imports a renderer's library (`three`; a
  `no-restricted-imports` group): it stays in the renderer's own package. The
  path zones above check folders only.
- The renderer folders (today only `three/`) don't import each other; common
  code moves to `shared/` or `spec/`.

## Consequences

- A new renderer draws from `useViewportSpec`'s output and reports camera
  moves to its `onCameraMove`; what else touches the store (fallback on
  `onUnsupported`) stays in its `app` glue.
  [ADR-0015](0015-remove-mathbox.md#adding-a-renderer) lists the steps for adding one.
- In three.js, an item draws as one block: none of its parts can go between
  another item's parts. MathBox is the same, since math3d gives every part of
  an item one `zOrder`.
- Opaque three.js draws follow the spec's order, not front to back
  (unmeasured; expected negligible at math3d's scene sizes).

## Alternatives considered

- **Each renderer reads the store itself.** A separate-workspace three.js
  renderer can't, and the spec components would be duplicated per renderer.
- **Coverage tables in `@math3d/viewport-spec`.** They key on
  `mathitem-configs` types, which would give the package a dependency.
