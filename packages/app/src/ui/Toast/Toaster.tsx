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

/**
 * An open dialog, drawer or popover closes on Escape at `document`. For a
 * viewport's `onKeyDown`, so that with focus on a toast only the toast closes.
 */
const keepEscape = (event: React.KeyboardEvent) => {
  if (event.key === "Escape") event.stopPropagation();
};

/** The app's stack of toasts that wait to be dismissed, fed by `toastManager`. */
const Toaster: React.FC<{ toastManager: ToastManager }> = ({
  toastManager,
}) => (
  <Toast.Provider toastManager={toastManager}>
    <Toast.Portal>
      {/* F6 focuses the viewport itself, so stop it here, not on each toast. */}
      <Toast.Viewport className={styles.viewport} onKeyDown={keepEscape}>
        <ToastList />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
);

const NoticeList: React.FC = () => {
  const { toasts, update, close } = Toast.useToastManager();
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
        // A click focuses the notice. Without this, its timer would close it once
        // the pointer moved off, even with its text selected.
        onFocus={() => update(toast.id, { timeout: 0 })}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            close(toast.id);
          }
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
      <Toast.Viewport
        aria-label="Notices"
        data-anchored-message
        onKeyDown={keepEscape}
      >
        <NoticeList />
      </Toast.Viewport>
    </Toast.Portal>
  </Toast.Provider>
);

const { createToastManager } = Toast;

export default Toaster;
export { createToastManager, NoticeToaster };
export type { ToastManager };
