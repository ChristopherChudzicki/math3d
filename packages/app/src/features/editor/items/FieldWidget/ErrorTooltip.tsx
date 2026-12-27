import React, { useId, useState } from "react";
import { Icon } from "@iconify/react/offline";
import triangleAlert from "@iconify-icons/lucide/triangle-alert";
import { checkGrammar } from "@math3d/math-grammar";
import { useToggle } from "@/util/hooks";
import { Tooltip } from "@/ui/Tooltip";
import { MathText } from "@/ui/MathLive";
import styles from "./ErrorTooltip.module.css";

interface Props {
  error?: Error;
  /**
   * The field's text as stored. The API refuses a scene with text outside the
   * grammar, but saves one with any other error, such as a half-typed `1+`.
   */
  text: string;
  /** Applied to the element wrapping `children`. */
  className?: string;
  /** The field; it must pass `aria-describedby` to its focusable element. */
  children: React.ReactElement<{ "aria-describedby"?: string }>;
}

/**
 * Shows `error` beside its field while focus is in the field or in the message,
 * and makes the message the field's accessible description meanwhile.
 */
const ErrorTooltip: React.FC<Props> = ({
  error,
  text,
  className,
  children,
}) => {
  const [isFocused, setIsFocused] = useToggle(false);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const tooltipId = useId();
  const showTooltip = isFocused && !!error?.message;
  // The error's class wouldn't tell: for some text outside the grammar, such as
  // `2é`, the parser throws a more specific error than `GrammarError`.
  const preventsSaving = showTooltip && !checkGrammar(text).ok;
  const describedBy = [
    children.props["aria-describedby"],
    showTooltip && tooltipId,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      ref={setAnchor}
      className={className}
      onBlur={setIsFocused.off}
      onFocus={setIsFocused.on}
    >
      {React.cloneElement(children, {
        "aria-describedby": describedBy || undefined,
      })}
      {/* Inside the span so that React passes it the message's focus and blur:
          a click on the message, to select its text, keeps it open. */}
      <Tooltip.Root
        open={showTooltip}
        // Otherwise Escape on the message wouldn't reach a popover around it.
        onOpenChange={(_open, details) => details.allowPropagation()}
      >
        {/* React also passes a press on the message to the sortable item around
            the field, which would drag it as the user selects text. */}
        <Tooltip.Popup
          id={tooltipId}
          anchor={anchor}
          side="bottom"
          data-dndkit-no-drag
        >
          {error && <MathText text={error.message} />}
          {preventsSaving && (
            <div className={styles.critical}>
              <Icon
                icon={triangleAlert}
                className={styles.icon}
                aria-hidden="true"
              />
              <span>
                <strong>Critical error:</strong> The scene cannot be saved until
                this is fixed.
              </span>
            </div>
          )}
        </Tooltip.Popup>
      </Tooltip.Root>
    </span>
  );
};

export default ErrorTooltip;
