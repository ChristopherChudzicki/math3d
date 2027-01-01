import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import invariant from "tiny-invariant";
import type { AlertSeverity } from "@/ui/Alert";

type BannerSpec = {
  /** Stable identity. Calling show() again with an id already present is a no-op. */
  id: string;
  severity: AlertSeverity;
  content: React.ReactNode;
  /** aria-label for the dismiss button. Defaults to "Dismiss notice". */
  ariaLabel?: string;
};

type BannersContextResult = {
  banners: BannerSpec[];
  show: (spec: BannerSpec) => void;
  dismiss: (id: string) => void;
};

const BannersContext = createContext<BannersContextResult>({
  banners: [],
  show: () => {
    throw new Error("BannersContext not provided");
  },
  dismiss: () => invariant(false, "BannersContext not provided"),
});

const BannersProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [banners, setBanners] = useState<BannerSpec[]>([]);

  const show: BannersContextResult["show"] = useCallback((spec) => {
    setBanners((prev) =>
      prev.some((b) => b.id === spec.id) ? prev : [...prev, spec],
    );
  }, []);

  const dismiss: BannersContextResult["dismiss"] = useCallback((id) => {
    setBanners((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const result = useMemo(
    () => ({ banners, show, dismiss }),
    [banners, show, dismiss],
  );

  return (
    <BannersContext.Provider value={result}>{children}</BannersContext.Provider>
  );
};

const useBanners = (): BannersContextResult => useContext(BannersContext);

export { BannersProvider, useBanners };
export type { BannerSpec };
