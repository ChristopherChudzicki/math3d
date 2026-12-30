import classNames from "classnames";
import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@iconify/react/offline";
import rotateCcw from "@iconify-icons/lucide/rotate-ccw";
import Button from "@/ui/Button";
import IconButton from "@/ui/IconButton";
import Switch from "@/ui/Switch";
import { Tooltip } from "@/ui/Tooltip";
import type { OnMathFieldChange } from "@/ui/MathLive";
import SmallMathField from "@/ui/SmallMathField";
import * as u from "@/util/styles/utils.module.css";
import invariant from "tiny-invariant";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";

import { useMathResults } from "@/store/scene/evaluation/mathScope";
import { IWidgetProps } from "./types";
import styles from "./widget.module.css";

const LITERAL_BOOLEAN_STRINGS = ["false", "true"];
const COMPUTED_NOTE =
  "Value is computed by expression. Reset to re-enable toggle switch control.";

const MathBoolean: React.FC<
  IWidgetProps & {
    ref?: React.Ref<HTMLDivElement>;
  }
> = (props) => {
  const {
    name,
    label,
    value,
    onChange,
    error,
    style,
    className,
    itemId,
    ref,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ...others
  } = props;
  invariant(itemId);
  const computedNoteId = useId();
  const [shouldUseExpression, setShouldUseExpression] = useState(
    !LITERAL_BOOLEAN_STRINGS.includes(value),
  );

  const mathScope = useMathScope();

  const triggerChange = useCallback(
    (newValue: string) => {
      const widgetChangeEvent = { name, value: newValue };
      onChange(widgetChangeEvent);
    },
    [name, onChange],
  );

  const handleChange: OnMathFieldChange = useCallback(
    (e) => {
      triggerChange(e.target.value);
    },
    [triggerChange],
  );

  const names = useMemo(() => [name], [name]);
  const result = !!useMathResults(mathScope, itemId, names)[name];

  const handleSwitchChange = useCallback(
    (checked: boolean) => triggerChange(checked ? "true" : "false"),
    [triggerChange],
  );

  const modeButtonRef = useRef<HTMLButtonElement>(null);
  // "Use Expression" and Reset replace each other, so the pressed one unmounts:
  // without this, a keyboard user's focus would fall back to <body>.
  const changeMode = (button: HTMLButtonElement, useExpression: boolean) => {
    const hadFocus = document.activeElement === button;
    flushSync(() => setShouldUseExpression(useExpression));
    if (hadFocus) modeButtonRef.current?.focus();
  };
  const handleReset: React.MouseEventHandler<HTMLButtonElement> = (e) => {
    triggerChange(String(result));
    changeMode(e.currentTarget, false);
  };
  const [tooltipOpen, setTooltipOpen] = useState(false);
  // The open tooltip describes the switch itself; don't repeat its text.
  const switchDescribedBy = [
    describedBy,
    shouldUseExpression && !tooltipOpen && computedNoteId,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={classNames(u.dFlex, u.alignItemsCenter, className)}
      ref={ref}
      role="group"
      {...others}
    >
      <Tooltip.Root
        disabled={!shouldUseExpression}
        onOpenChange={setTooltipOpen}
      >
        <Tooltip.Trigger
          aria-describedby={switchDescribedBy || undefined}
          render={
            <Switch
              checked={result}
              disabled={shouldUseExpression}
              className={u.mr2}
              onCheckedChange={handleSwitchChange}
              aria-label={`Toggle property: ${label}`}
            />
          }
        />
        <Tooltip.Popup>{COMPUTED_NOTE}</Tooltip.Popup>
      </Tooltip.Root>
      {shouldUseExpression && (
        <span id={computedNoteId} className={u.visuallyHidden}>
          {COMPUTED_NOTE}
        </span>
      )}
      {shouldUseExpression && (
        <SmallMathField
          aria-label={`Math Expression for: ${label}`}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          style={style}
          className={classNames(
            { [styles["has-error"]]: error },
            u.flex1,
            styles["field-widget-input"],
          )}
          onChange={handleChange}
          value={value}
        />
      )}
      {shouldUseExpression ? (
        <Tooltip.Root>
          <Tooltip.Trigger
            render={
              <IconButton
                ref={modeButtonRef}
                label="Reset"
                size="sm"
                onClick={handleReset}
              >
                <Icon icon={rotateCcw} aria-hidden="true" />
              </IconButton>
            }
          />
          <Tooltip.Popup>Reset to a toggle switch</Tooltip.Popup>
        </Tooltip.Root>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          ref={modeButtonRef}
          onClick={(e) => changeMode(e.currentTarget, true)}
          className={styles["detail-text"]}
        >
          Use Expression
        </Button>
      )}
    </div>
  );
};

export default MathBoolean;
