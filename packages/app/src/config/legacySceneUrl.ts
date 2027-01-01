import invariant from "tiny-invariant";

const LEGACY_APP_BASE_URL = import.meta.env.VITE_LEGACY_APP_BASE_URL;
invariant(LEGACY_APP_BASE_URL, "VITE_LEGACY_APP_BASE_URL is not set");

/** A scene's page on the old version of Math3d, `old.math3d.org`. */
export const legacySceneUrl = (key: string) => `${LEGACY_APP_BASE_URL}/${key}`;
