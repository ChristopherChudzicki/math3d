import React from "react";
import classNames from "classnames";
import Button from "@/ui/Button";
import type { ButtonProps, ButtonSize } from "@/ui/Button";
import * as styles from "./IconButton.module.css";

type IconButtonProps = Omit<ButtonProps, "aria-label" | "aria-labelledby"> & {
  /** Accessible name; required because the button shows only icons. */
  label: string;
};

/**
 * IconButton's classes, for a Button that shows only an icon some of the
 * time: swapping it for an IconButton would remount it and drop its focus.
 */
const iconButtonClassName = (size: ButtonSize = "md"): string =>
  classNames(styles.iconButton, styles[size]);

const IconButton: React.FC<IconButtonProps> = ({
  label,
  variant = "ghost",
  size = "md",
  className,
  ...others
}) => (
  <Button
    {...others}
    variant={variant}
    size={size}
    aria-label={label}
    className={classNames(iconButtonClassName(size), className)}
  />
);

export default IconButton;
export { iconButtonClassName };
export type { IconButtonProps };
