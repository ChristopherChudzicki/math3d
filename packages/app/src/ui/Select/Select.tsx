import React from "react";
import classNames from "classnames";
import { Select as BaseSelect } from "@base-ui/react/select";
import { Icon } from "@iconify/react/offline";
import check from "@iconify-icons/lucide/check";
import chevronDown from "@iconify-icons/lucide/chevron-down";
import surface from "@/ui/popupSurface.module.css";
import * as styles from "./Select.module.css";

/** Pass `items` so the trigger shows the chosen item's label, not its value. */
const { Root } = BaseSelect;

type TriggerProps = Omit<BaseSelect.Trigger.Props, "className" | "children"> & {
  className?: string;
};

/** The closed control: the chosen item's label and an arrow. */
const Trigger: React.FC<TriggerProps> = ({ className, ...others }) => (
  <BaseSelect.Trigger
    {...others}
    className={classNames(styles.trigger, className)}
  >
    <BaseSelect.Value className={styles.value} />
    <BaseSelect.Icon className={styles.arrow}>
      <Icon icon={chevronDown} />
    </BaseSelect.Icon>
  </BaseSelect.Trigger>
);

type PopupProps = Omit<BaseSelect.Popup.Props, "className"> & {
  className?: string;
};

/**
 * The list of items, with its portal and positioner. Name it like its trigger,
 * with `aria-label` or `aria-labelledby`.
 */
const Popup: React.FC<PopupProps> = ({ className, ...others }) => (
  // React passes presses on the list, and on the backdrop around it, to a
  // sortable item around the trigger, which would drag it.
  <BaseSelect.Portal className={surface.popupLayer} data-dndkit-no-drag>
    <BaseSelect.Positioner
      className={styles.positioner}
      align="start"
      sideOffset={4}
      alignItemWithTrigger={false}
    >
      <BaseSelect.Popup
        {...others}
        className={classNames(surface.popupSurface, styles.popup, className)}
      />
    </BaseSelect.Positioner>
  </BaseSelect.Portal>
);

type ItemProps = Omit<BaseSelect.Item.Props, "className"> & {
  className?: string;
};

/** One choice; a checkmark marks the chosen one. */
const Item: React.FC<ItemProps> = ({ className, children, ...others }) => (
  <BaseSelect.Item {...others} className={classNames(styles.item, className)}>
    <BaseSelect.ItemIndicator keepMounted className={styles.checkmark}>
      <Icon icon={check} />
    </BaseSelect.ItemIndicator>
    <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
  </BaseSelect.Item>
);

export { Root, Trigger, Popup, Item };
export type { TriggerProps, PopupProps, ItemProps };
