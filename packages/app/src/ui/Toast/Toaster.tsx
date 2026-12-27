import React from "react";
import { Toast } from "@base-ui/react/toast";
import type { ToastManager } from "@base-ui/react/toast";
import { Icon } from "@iconify/react/offline";
import circleAlert from "@iconify-icons/lucide/circle-alert";
import x from "@iconify-icons/lucide/x";
import Button from "@/ui/Button";
import IconButton from "@/ui/IconButton";
import * as styles from "./Toaster.module.css";

const ToastList: React.FC = () => {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      swipeDirection="up"
      className={styles.toast}
      // Without a Toast.Title, the root (role="dialog") has no name.
      aria-label="Error"
    >
      <Toast.Content className={styles.content}>
        <Icon icon={circleAlert} className={styles.icon} aria-hidden="true" />
        <Toast.Description className={styles.description} />
        <Toast.Close render={<IconButton label="Dismiss" size="sm" />}>
          <Icon icon={x} aria-hidden="true" />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
};

/** The app's stack of toasts that wait to be dismissed, fed by `toastManager`. */
const Toaster: React.FC<{ toastManager: ToastManager }> = ({
  toastManager,
}) => (
  <Toast.Provider toastManager={toastManager}>
    <Toast.Portal>
      <Toast.Viewport
        className={styles.viewport}
        // An open dialog or drawer closes on Escape at `document`; F6 focuses
        // this viewport, so stop it here rather than on each toast.
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
      >
        <ToastList />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
);

const NoticeList: React.FC = () => {
  const { toasts, close } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Positioner
      key={toast.id}
      toast={toast}
      side="right"
      sideOffset={8}
      // With no room to the side, above before below: a field's error opens
      // below it.
      collisionAvoidance={{ fallbackAxisSide: "start" }}
      className={styles.positioner}
    >
      <Toast.Root
        toast={toast}
        className={styles.notice}
        aria-label="Notice"
        // Escape closes only the notice, not a popover around its anchor too, and
        // goes back to the anchor. The blur comes first because a math field's
        // `focus` gives up if focus moves again soon, as when the notice unmounts.
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          (event.target as HTMLElement).blur();
          close(toast.id);
          const anchor = toast.positionerProps?.anchor;
          if (anchor instanceof HTMLElement) anchor.focus();
        }}
      >
        <Toast.Content className={styles.noticeContent}>
          <Toast.Description className={styles.description} />
          {toast.actionProps ? (
            <Toast.Action
              render={<Button size="sm" variant="ghost" tone="primary" />}
            />
          ) : null}
          <Toast.Close render={<IconButton label="Dismiss" size="sm" />}>
            <Icon icon={x} aria-hidden="true" />
          </Toast.Close>
        </Toast.Content>
      </Toast.Root>
    </Toast.Positioner>
  ));
};

/**
 * Short notices shown beside the element they're about (`positionerProps`'
 * `anchor`). Kept apart from `Toaster`, whose viewport is transformed, which
 * would offset anchored toasts.
 */
const NoticeToaster: React.FC<{ toastManager: ToastManager }> = ({
  toastManager,
}) => (
  <Toast.Provider toastManager={toastManager}>
    <Toast.Portal>
      <Toast.Viewport aria-label="Notices" data-notices>
        <NoticeList />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
);

const { createToastManager } = Toast;

export default Toaster;
export { createToastManager, NoticeToaster };
export type { ToastManager };
