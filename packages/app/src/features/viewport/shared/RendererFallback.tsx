import React from "react";
import Button from "@/ui/Button";
import { DEFAULT_RENDERER } from "@/services/renderer/renderers";
import type { Renderer } from "@/services/renderer/renderers";
import { useSwitchRenderer } from "@/services/renderer/useSwitchRenderer";

/**
 * Says why `renderer` isn't drawing and offers the default if it's another. The
 * button never shows while the default is the only renderer (docs/adr/0015).
 */
const RendererFallback: React.FC<{ renderer: Renderer; message: string }> = ({
  renderer,
  message,
}) => {
  const switchRenderer = useSwitchRenderer();
  // Centered: an open sidebar covers the viewport's left edge.
  return (
    <div
      style={{
        display: "grid",
        placeContent: "center",
        justifyItems: "center",
        gap: "1em",
        height: "100%",
        padding: "1em",
      }}
    >
      <p role="alert" style={{ margin: 0 }}>
        {message}
      </p>
      {renderer === DEFAULT_RENDERER ? null : (
        <Button onClick={() => switchRenderer(DEFAULT_RENDERER)}>
          Switch to the default renderer
        </Button>
      )}
    </div>
  );
};

export default RendererFallback;
