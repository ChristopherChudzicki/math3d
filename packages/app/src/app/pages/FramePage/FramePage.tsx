import React from "react";
import { getRouteApi } from "@tanstack/react-router";

import ThreeViewport from "@/features/viewport/three/ThreeViewport";
import { DEFAULT_RENDERER, isRenderer } from "@/services/renderer/renderers";
import type { Renderer } from "@/services/renderer/renderers";
import useSceneLoader from "@/app/useSceneLoader";

const VIEWPORTS: Record<Renderer, React.ReactElement> = {
  threejs: <ThreeViewport loader={false} />,
};

const route = getRouteApi("/app/frame/$sceneKey");

/**
 * A bare, scene-only view for headless screenshots — no editor UI (no header,
 * sidebar, controls, or virtual keyboard). It loads the scene by key and
 * renders only the 3D scene, full-viewport, with the renderer `?renderer=`
 * names (the default renderer without it; never the stored preference). The
 * scene's container gets `data-scene-ready="true"` once drawn and settled;
 * a renderer sets `data-scene-error` when it can't draw. There is no automatic
 * fallback.
 */
const FramePage: React.FC = () => {
  const { sceneKey } = route.useParams();
  useSceneLoader(sceneKey);
  const { renderer } = route.useSearch();
  const param = renderer === undefined ? DEFAULT_RENDERER : renderer;
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      {isRenderer(param) ? (
        VIEWPORTS[param]
      ) : (
        <div data-testid="scene" data-scene-error="invalid-renderer" />
      )}
    </div>
  );
};

export default FramePage;
