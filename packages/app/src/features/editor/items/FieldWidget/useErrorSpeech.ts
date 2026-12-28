import { useEffect, useState } from "react";

/**
 * How long a focused field must be unchanged, in ms, before its error is
 * announced. Half-typed math is nearly always an error: without the pause, a
 * screen reader would speak one after each key.
 */
const TYPING_PAUSE = 1000;

/**
 * What screen readers are told of a field's error, `spoken` ("" for none):
 * - `description`: read when focus comes to the field. While the field has
 *   focus it gains no text (`useTextboxAria` says why), and is cleared once
 *   its error is fixed or another is announced.
 * - `announcement`: for a live region. An error that appears while the field
 *   has focus, once `text` has been unchanged for `TYPING_PAUSE`. One that
 *   appears without focus isn't announced: renaming a variable can put one in
 *   every field that uses it.
 * - `invalid`: whether either of those has an error to say. So a focused field
 *   isn't invalid until its error is announced: half-typed math has one after
 *   most keys.
 */
const useErrorSpeech = (spoken: string, text: string, isFocused: boolean) => {
  // A field never has focus when it is first rendered.
  const [description, setDescription] = useState(spoken);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (!isFocused || !spoken) {
      setDescription(spoken);
      setAnnouncement("");
      return undefined;
    }
    // Read when focus came, so not news.
    if (spoken === description) return undefined;
    const timer = setTimeout(() => {
      setAnnouncement(spoken);
      setDescription("");
    }, TYPING_PAUSE);
    return () => clearTimeout(timer);
    // `text` restarts the pause when a key leaves the error as it was.
  }, [spoken, text, isFocused, description]);

  return {
    description,
    announcement,
    invalid: !!(description || announcement),
  };
};

export { TYPING_PAUSE, useErrorSpeech };
