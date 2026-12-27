/**
 * Whether `target` is in a notice. Notices are portalled to `document.body`, so
 * a press or focus there, as when selecting a notice's text, looks as if it left
 * the field or popover the notice is about.
 */
const isInNotice = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest("[data-notices]") !== null;

export default isInNotice;
