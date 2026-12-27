/**
 * Whether `target` is inside a message shown beside a control: a field's error
 * tooltip or a notice, marked with `data-anchored-message`. Messages are
 * portalled to `document.body`, so a press or focus there looks as if it left
 * the control, and closing on it would keep the user from selecting the text.
 */
const isAnchoredMessageTarget = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest("[data-anchored-message]") !== null;

export { isAnchoredMessageTarget };
