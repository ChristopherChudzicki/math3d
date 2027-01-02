import React from "react";
import classNames from "classnames";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { isVirtualKeyboardTarget } from "@/ui/MathLive/virtualKeyboard";
import isInNotice from "@/ui/Toast/isInNotice";
import surface from "@/ui/popupSurface.module.css";
import * as styles from "./Popover.module.css";

const { Trigger, Close, Description } = BasePopover;

type RootProps = BasePopover.Root.Props;

/**
 * Groups the popover's parts. MathLive's virtual keyboard and notices don't
 * count as outside the popover: its math fields can be typed into with the
 * keyboard, and the text of their notices can be selected.
 */
const Root: React.FC<RootProps> = ({ onOpenChange, ...others }) => (
  <BasePopover.Root
    {...others}
    onOpenChange={(open, eventDetails) => {
      const { reason, event } = eventDetails;
      if (
        (reason === "outside-press" &&
          (isVirtualKeyboardTarget(event.target) ||
            isInNotice(event.target) ||
            // A drag that starts on the notice and ends off it is a click on
            // their common ancestor. Only for a click: a tap counts as a press
            // before it moves focus, so one outside would be missed.
            (event.type === "click" && isInNotice(document.activeElement)))) ||
        (reason === "focus-out" &&
          event instanceof FocusEvent &&
          isInNotice(event.relatedTarget))
      ) {
        eventDetails.cancel();
        return;
      }
      onOpenChange?.(open, eventDetails);
    }}
  />
);

type PopupProps = Omit<BasePopover.Popup.Props, "className"> &
  Pick<
    BasePopover.Positioner.Props,
    | "anchor"
    | "side"
    | "align"
    | "sideOffset"
    | "alignOffset"
    | "collisionAvoidance"
  > & {
    className?: string;
  };

/**
 * The popover surface, with its portal and positioner. Positioned against the
 * trigger, or against `anchor` for a popover opened some other way.
 */
const Popup: React.FC<PopupProps> = ({
  anchor,
  side = "bottom",
  align = "center",
  sideOffset = 6,
  alignOffset,
  collisionAvoidance,
  className,
  ...others
}) => (
  <BasePopover.Portal>
    <BasePopover.Positioner
      className={styles.positioner}
      anchor={anchor}
      side={side}
      align={align}
      sideOffset={sideOffset}
      alignOffset={alignOffset}
      collisionAvoidance={collisionAvoidance}
    >
      <BasePopover.Popup
        {...others}
        className={classNames(surface.popupSurface, styles.popup, className)}
      />
    </BasePopover.Positioner>
  </BasePopover.Portal>
);

type TitleProps = Omit<BasePopover.Title.Props, "className"> & {
  className?: string;
};

const Title: React.FC<TitleProps> = ({ className, ...others }) => (
  <BasePopover.Title
    {...others}
    className={classNames(styles.title, className)}
  />
);

export { Root, Trigger, Popup, Close, Title, Description };
export type { RootProps, PopupProps, TitleProps };
