import React, { useEffect, useId, useMemo, useState } from "react";
import classNames from "classnames";
import { Icon } from "@iconify/react/offline";
import triangleAlert from "@iconify-icons/lucide/triangle-alert";
import { checkGrammar } from "@math3d/math-grammar";
import { useToggle } from "@/util/hooks";
import { Tooltip } from "@/ui/Tooltip";
import { MathText, spokenText } from "@/ui/MathLive";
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
 * How long a focused field must be unchanged, in ms, before its error is
 * announced. Half-typed math is nearly always an error: without the pause, a
 * screen reader would speak one after each key.
 */
const TYPING_PAUSE = 1000;

const CRITICAL = {
  label: "Critical error:",
  text: "The scene cannot be saved until this is fixed.",
};

/**
 * Whether the API would refuse the field's text. The error's class wouldn't
 * tell: for some text outside the grammar, such as `2é`, the parser throws a
 * more specific error than `GrammarError`.
 */
const preventsSaving = (text: string) => !checkGrammar(text).ok;

const ErrorMessage: React.FC<{ message: string; text: string }> = ({
  message,
  text,
}) => (
  <>
    <MathText text={message} />
    {preventsSaving(text) && (
      <div className={styles.critical}>
        <Icon icon={triangleAlert} className={styles.icon} aria-hidden="true" />
        <span>
          <strong>{CRITICAL.label}</strong> {CRITICAL.text}
        </span>
      </div>
    )}
  </>
);

/** `ErrorMessage` as a screen reader should speak it; "" without an error. */
const spokenError = (message: string | undefined, text: string) => {
  if (!message) return "";
  const critical = preventsSaving(text)
    ? ` ${CRITICAL.label} ${CRITICAL.text}`
    : "";
  return `${spokenText(message)}${critical}`;
};

/**
 * What screen readers are told of a field's error, `spoken`:
 * - `description`: for when focus comes to the field. It changes only while
 *   focus is elsewhere, and is cleared as soon as the error is fixed. By its
 *   source, NVDA speaks a focused element's description each time it changes,
 *   on top of the announcement.
 * - `announcement`: an error from an edit to this field, once typing pauses or
 *   focus leaves. While typing goes on, the previous one stays. An error from
 *   elsewhere isn't announced: renaming a variable can put one in every field
 *   that uses it.
 */
const useErrorSpeech = (spoken: string, text: string, isFocused: boolean) => {
  const [description, setDescription] = useState("");
  const [announcement, setAnnouncement] = useState("");
  // An error that was there when focus came is known from the description.
  const isNews = !!announcement || spoken !== description;

  useEffect(() => {
    if (!isFocused || !spoken) {
      setDescription(spoken);
      setAnnouncement((last) => (last === spoken ? last : ""));
      return undefined;
    }
    if (!isNews) return undefined;
    const timer = setTimeout(() => setAnnouncement(spoken), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [spoken, text, isFocused, isNews]);

  return {
    description,
    announcement,
    onFocus: () => setAnnouncement(""),
    onBlur: () => {
      if (isNews) setAnnouncement(spoken);
    },
  };
};

/**
 * Shows `error` beside its field while focus is in the field or in the message.
 * Screen readers get it as the field's description, and as an announcement once
 * typing pauses.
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
  const message = error?.message;
  const showTooltip = isFocused && !!message;
  const spoken = useMemo(() => spokenError(message, text), [message, text]);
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
      onBlur={() => {
        setIsFocused.off();
        speech.onBlur();
      }}
      onFocus={() => {
        setIsFocused.on();
        speech.onFocus();
      }}
    >
      {React.cloneElement(children, {
        "aria-describedby": describedBy || undefined,
        // On a custom element, React writes `true` as "", which means false.
        "aria-invalid": speech.description ? "true" : "false",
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
        <Tooltip.Popup anchor={anchor} side="bottom" data-dndkit-no-drag>
          {showTooltip && <ErrorMessage message={message} text={text} />}
        </Tooltip.Popup>
      </Tooltip.Root>
    </span>
  );
};

export default ErrorTooltip;
