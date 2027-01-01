import React, { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react/offline";
import xIcon from "@iconify-icons/lucide/x";
import Alert from "@/ui/Alert";
import IconButton from "@/ui/IconButton";
import { useElementResize } from "@/util/hooks";
import { useBanners } from "./BannerContext";
import type { BannerSpec } from "./BannerContext";
import styles from "./BannerDisplay.module.css";

const BannerItem: React.FC<{
  banner: BannerSpec;
  onDismiss: () => void;
}> = ({ banner, onDismiss }) => (
  <Alert
    className={styles.banner}
    severity={banner.severity}
    announce={false}
    action={
      <IconButton
        size="sm"
        className={styles.dismiss}
        label={banner.ariaLabel ?? "Dismiss notice"}
        onClick={onDismiss}
      >
        <Icon icon={xIcon} aria-hidden="true" />
      </IconButton>
    }
  >
    {banner.content}
  </Alert>
);

// Keeps --banner-height in sync with its own rendered height, for the
// sidebar's scroll-height calc (ControlTabs.module.css).
const BannerDisplay: React.FC = () => {
  const { banners, dismiss } = useBanners();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number | null>(null);

  useElementResize(container, () => {
    if (!container) return;
    const { offsetHeight } = container;
    if (lastHeightRef.current === offsetHeight) return;
    lastHeightRef.current = offsetHeight;
    document.body.style.setProperty("--banner-height", `${offsetHeight}px`);
  });

  useEffect(
    () => () => {
      document.body.style.removeProperty("--banner-height");
    },
    [],
  );

  return (
    // The live region is this always-mounted container: a region inserted
    // with its text already inside isn't reliably announced.
    <div ref={setContainer} aria-live="polite">
      {banners.map((banner) => (
        <BannerItem
          key={banner.id}
          banner={banner}
          onDismiss={() => dismiss(banner.id)}
        />
      ))}
    </div>
  );
};

export default BannerDisplay;
