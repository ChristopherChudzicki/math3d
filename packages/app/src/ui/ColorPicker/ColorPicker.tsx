import { Icon } from "@iconify/react/offline";
import triangleAlert from "@iconify-icons/lucide/triangle-alert";
import classNames from "classnames";
import React, { MouseEventHandler, useCallback, useState } from "react";
import { readColor } from "@math3d/mathitem-configs";
import TextField from "@/ui/TextField";

import styles from "./ColorPicker.module.css";

interface ColorWithStyle {
  backgroundPreview: string;
  value: string;
  label: string;
}

interface ColorPickerEvent {
  value: string;
}

interface ColorSquareProps {
  color: ColorWithStyle;
  textOnly?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}

const ColorSquare: React.FC<ColorSquareProps> = (props) => {
  const { color, onClick, textOnly = false } = props;

  const childProps = {
    "aria-label": color.label,
    style: { background: color.backgroundPreview },
    className: classNames(
      {
        [styles["text-color-swatch"]]: textOnly,
      },
      styles["color-swatch"],
    ),
  };
  if (onClick) {
    return <button type="button" {...childProps} onClick={onClick} />;
  }
  return <div {...childProps} />;
};

type OnColorChange = (event: ColorPickerEvent) => void;

interface ColorPickerProps {
  value: string;
  style?: React.CSSProperties;
  /**
   * Fired when a new color is picked, i.e,
   *  - a swatch is clicked
   *  - a *valid* color is entered in the text-entry
   */
  onChange?: OnColorChange;
  className?: string;
  colors: ColorWithStyle[];
}

const NOT_A_COLOR =
  "Not a color. Try #3090ff, rgb(48, 144, 255), hsl(212, 100%, 59%) or a name like red.";

/** The color `text` names: one of `colors`, or any other that can be read. */
const findColor = (
  text: string,
  colors: ColorWithStyle[],
): ColorWithStyle | undefined => {
  const value = text.trim();
  const listed = colors.find((c) => c.value === value);
  if (listed) return listed;
  const hex = readColor(value);
  return hex ? { value, backgroundPreview: hex, label: value } : undefined;
};

/**
 * A color picker that:
 *  - displays swatches for predefined colors and gradients.
 *  - allows text-entry of colors for some freedom
 * Only predefined gradients are supported; users cannot create their own
 * gradients.
 */
const ColorPicker: React.FC<ColorPickerProps> = (props) => {
  const { style, className, value, colors, onChange } = props;
  const [current, setCurrent] = useState(value);

  const picked = findColor(current, colors);
  const handleColor = useCallback(
    (text: string) => {
      setCurrent(text);
      const found = findColor(text, colors);
      if (found) onChange?.({ value: found.value });
    },
    [onChange, colors],
  );
  const handleChange: React.ChangeEventHandler<HTMLInputElement> = useCallback(
    (e) => handleColor(e.target.value),
    [handleColor],
  );

  return (
    <div
      style={style}
      className={classNames(styles["color-picker-grid"], className)}
    >
      {colors.map((c) => {
        return (
          <ColorSquare
            key={c.value}
            color={c}
            onClick={() => handleColor(c.value)}
          />
        );
      })}
      <TextField
        className={styles["color-input"]}
        onChange={handleChange}
        value={current}
        label="Custom Color"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        invalid={!picked}
        description={picked ? undefined : NOT_A_COLOR}
        startAdornment={
          picked ? (
            <ColorSquare color={picked} textOnly />
          ) : (
            <Icon icon={triangleAlert} aria-hidden="true" />
          )
        }
      />
    </div>
  );
};

export type { OnColorChange };
export default ColorPicker;
