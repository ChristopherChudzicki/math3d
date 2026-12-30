import React, { Suspense } from "react";
import * as Sentry from "@sentry/react";
import { useAppSelector } from "@/store/hooks";
import * as select from "@/store/scene/state/selectors";
import type { Renderer } from "@/services/renderer/renderers";
import is3dDisabled from "./is3dDisabled";
import { useHasViewportItems } from "./useViewportItems";
import { useLoadFlag } from "./useLoadFlag";
import RendererFallback from "./RendererFallback";

type Props = {
  renderer: Renderer;
  /** Shown after a render error. */
  errorMessage: string;
  /** The renderer has called `ViewportHooks.onReady` for this scene load. */
  ready: boolean;
  /** The renderer can't run in this browser: show `unsupportedMessage` instead. */
  unsupported?: boolean;
  unsupportedMessage?: string;
  className?: string;
  /** What screen readers call the drawing. Omit it where the scene is decoration. */
  label?: string;
  /** The renderer, usually behind a `React.lazy`. */
  children: React.ReactNode;
  /**
   * Drawn over the renderer while there's no failure, starting before the first
   * scene arrives. Each later scene load remounts it.
   */
  overlay?: React.ReactNode;
};

/** The scene container for a renderer loaded behind `React.lazy`. */
const ViewportShell: React.FC<Props> = ({
  renderer,
  errorMessage,
  ready,
  unsupported = false,
  unsupportedMessage = "",
  className,
  label,
  children,
  overlay,
}) => {
  const hasRequired = useHasViewportItems();
  const loadCount = useAppSelector(select.loadCount);
  const loaded = useAppSelector((state) => state.scene.loaded);
  const [errored, setErrored] = useLoadFlag();
  const enabled = !is3dDisabled();
  const show = enabled && hasRequired;
  let failure: "unsupported" | "error" | undefined;
  if (unsupported) failure = "unsupported";
  else if (errored) failure = "error";
  const showOverlay = enabled && (hasRequired || !loaded) && !failure;
  return (
    <div
      data-testid="scene"
      data-renderer={renderer}
      data-scene-ready={ready && !failure ? "true" : undefined}
      data-scene-error={failure}
      className={className}
      style={{ width: "100%", height: "100%", position: "relative" }}
    >
      {show ? (
        // A failed chunk load or a render error throws here; past this
        // boundary it would replace the whole editor with the route's error
        // page. Loading another scene remounts it, clearing a render error;
        // React.lazy caches a rejected import(), so a failed load stays
        // failed until reload.
        <Sentry.ErrorBoundary
          key={loadCount}
          fallback={
            <RendererFallback renderer={renderer} message={errorMessage} />
          }
          onError={setErrored}
        >
          {failure ? (
            <RendererFallback
              renderer={renderer}
              message={unsupported ? unsupportedMessage : errorMessage}
            />
          ) : (
            // Screen readers skip what's inside an img, so RendererFallback
            // and the overlay stay outside it.
            <div
              role={label ? "img" : undefined}
              aria-label={label}
              style={{ width: "100%", height: "100%" }}
            >
              {/* The unit tests' waitForAppReady waits for this test ID to go. */}
              <Suspense fallback={<div data-testid="renderer-loading" />}>
                {children}
              </Suspense>
            </div>
          )}
        </Sentry.ErrorBoundary>
      ) : null}
      {showOverlay ? (
        // Waiting for the first scene (load 0) and drawing it (load 1) share a
        // key, so the overlay carries on when the scene arrives.
        <React.Fragment key={`overlay-${Math.max(loadCount, 1)}`}>
          {overlay}
        </React.Fragment>
      ) : null}
    </div>
  );
};

export default ViewportShell;
