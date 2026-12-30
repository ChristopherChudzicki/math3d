import React, { useId, useState } from "react";
import classNames from "classnames";
import { Icon } from "@iconify/react/offline";
import triangleAlert from "@iconify-icons/lucide/triangle-alert";
import { checkGrammar } from "@math3d/math-grammar";
import { useToggle } from "@/util/hooks";
import { Tooltip } from "@/ui/Tooltip";
import { MathText, spokenText } from "@/ui/MathLive";
import * as u from "@/util/styles/utils.module.css";
import useKeyboardInset from "@/features/editor/virtualKeyboard/useKeyboardInset";
import styles from "./ErrorTooltip.module.css";
import { useErrorSpeech } from "./useErrorSpeech";

interface Props {
  error?: Error;
  /**
   * The field's text as stored. The API refuses a scene with text outside the
   * grammar, but saves one with any other error, such as a half-typed `1+`.
   */
  text: string;
  /** Applied to the element wrapping `children`. */
  className?: string;
  /** The field; it must pass these to its focusable element. */
  children: React.ReactElement<{
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }>;
}

const CRITICAL = "The scene cannot be saved until this is fixed.";

/**
 * Shows `error` beside its field while focus is in the field or in the message.
 * `useErrorSpeech` says what screen readers get.
 */
const ErrorTooltip: React.FC<Props> = ({
  error,
  text,
  className,
  children,
}) => {
  const [isFocused, setIsFocused] = useToggle(false);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const descriptionId = useId();
  const keyboardInset = useKeyboardInset();
  const message = error?.message;
  const showTooltip = isFocused && !!message;
  // Whether the API would refuse the field's text. The error's class wouldn't
  // tell: for some text outside the grammar, such as `2é`, the parser throws a
  // more specific error than `GrammarError`.
  const preventsSaving = !!message && !checkGrammar(text).ok;
  const spoken = message
    ? `${spokenText(message)}${preventsSaving ? ` Critical error: ${CRITICAL}` : ""}`
    : "";
  const speech = useErrorSpeech(spoken, text, isFocused);
  const describedBy = [
    children.props["aria-describedby"],
    speech.description && descriptionId,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      ref={setAnchor}
      // The announcement is absolutely positioned. Without a positioned parent it
      // doesn't scroll with its field, and can scroll the whole app instead.
      className={classNames(u.positionRelative, className)}
      onBlur={setIsFocused.off}
      onFocus={setIsFocused.on}
    >
      {/* eslint-disable-next-line @eslint-react/no-clone-element -- describes the caller's own field */}
      {React.cloneElement(children, {
        "aria-describedby": describedBy || undefined,
        "aria-invalid": speech.invalid,
      })}
      <span id={descriptionId} hidden>
        {speech.description}
      </span>
      {/* Always rendered: a live region announces only what changes in it. */}
      <span className={u.visuallyHidden} aria-live="polite" aria-atomic="true">
        {speech.announcement}
      </span>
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
          anchor={anchor}
          side="bottom"
          // Clears "+ Add", which hangs just below an object's last field.
          sideOffset={20}
          // Opens above the field when the math keyboard would cover it.
          collisionPadding={{
            top: 5,
            right: 5,
            bottom: keyboardInset,
            left: 5,
          }}
          data-dndkit-no-drag
        >
          {message && <MathText text={message} />}
          {preventsSaving && (
            <div className={styles.critical}>
              <Icon
                icon={triangleAlert}
                className={styles.icon}
                aria-hidden="true"
              />
              <span>
                <strong>Critical error:</strong> {CRITICAL}
              </span>
            </div>
          )}
        </Tooltip.Popup>
      </Tooltip.Root>
    </span>
  );
};

export default ErrorTooltip;
