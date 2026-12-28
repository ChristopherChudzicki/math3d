import React, { useEffect, useId, useState } from "react";
import { Icon } from "@iconify/react/offline";
import triangleAlert from "@iconify-icons/lucide/triangle-alert";
import { checkGrammar } from "@math3d/math-grammar";
import { useToggle } from "@/util/hooks";
import { Tooltip } from "@/ui/Tooltip";
import { MathText } from "@/ui/MathLive";
import * as u from "@/util/styles/utils.module.css";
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
  /** The field; it must pass these to its focusable element. */
  children: React.ReactElement<{
    "aria-describedby"?: string;
    "aria-invalid"?: "true" | "false";
  }>;
}

/**
 * How long a focused field must be unchanged, in ms, before screen readers are
 * told of its error. Half-typed math is nearly always an error: without the
 * pause, they would speak one after each key.
 */
const TYPING_PAUSE = 1000;

type Problem = {
  message: string;
  /** Not told by the error's class: for some text outside the grammar, such as
   * `2é`, the parser throws a more specific error than `GrammarError`. */
  preventsSaving: boolean;
};

const getProblem = (message: string, text: string): Problem => ({
  message,
  preventsSaving: !checkGrammar(text).ok,
});

/** The field's error, once typing pauses; none as soon as it is fixed. */
const useSettledProblem = (
  message: string | undefined,
  text: string,
  isFocused: boolean,
) => {
  const [settled, setSettled] = useState<Problem | null>(null);
  useEffect(() => {
    const settle = () => setSettled(message ? getProblem(message, text) : null);
    if (!message || !isFocused) {
      settle();
      return undefined;
    }
    const timer = setTimeout(settle, TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [message, text, isFocused]);
  return settled;
};

const ProblemMessage: React.FC<Problem> = ({ message, preventsSaving }) => (
  <>
    <MathText text={message} />
    {preventsSaving && (
      <div className={styles.critical}>
        <Icon icon={triangleAlert} className={styles.icon} aria-hidden="true" />
        <span>
          <strong>Critical error:</strong> The scene cannot be saved until this
          is fixed.
        </span>
      </div>
    )}
  </>
);

/**
 * Shows `error` beside its field while focus is in the field or in the message.
 * For screen readers, the message is the field's description, and is announced
 * when it appears or changes while focus is there.
 */
const ErrorTooltip: React.FC<Props> = ({
  error,
  text,
  className,
  children,
}) => {
  const [isFocused, setIsFocused] = useToggle(false);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const problemId = useId();
  const message = error?.message;
  const showTooltip = isFocused && !!message;
  const settled = useSettledProblem(message, text, isFocused);
  const describedBy = [children.props["aria-describedby"], settled && problemId]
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
        // On a custom element, React writes `true` as "", which means false.
        "aria-invalid": settled ? "true" : "false",
      })}
      {/* Always rendered: a live region announces only what changes in it. */}
      <span
        id={problemId}
        className={u.visuallyHidden}
        aria-live={isFocused ? "polite" : "off"}
        aria-atomic="true"
      >
        {settled && <ProblemMessage {...settled} />}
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
        <Tooltip.Popup anchor={anchor} side="bottom" data-dndkit-no-drag>
          {showTooltip && <ProblemMessage {...getProblem(message, text)} />}
        </Tooltip.Popup>
      </Tooltip.Root>
    </span>
  );
};

export default ErrorTooltip;
