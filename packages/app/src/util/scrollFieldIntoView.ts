/** Scrolls `field` into view, with as much of its form as fits. */
const scrollFieldIntoView = (field: Element): void => {
  field.closest("form")?.scrollIntoView({ block: "nearest" });
  // A form can be taller than the space for it.
  field.scrollIntoView({ block: "nearest" });
};

/** Does that for the focused field, if it is inside `container`. */
const scrollFocusedFieldIntoView = (container: HTMLElement): void => {
  const { activeElement } = document;
  if (activeElement && container.contains(activeElement)) {
    scrollFieldIntoView(activeElement);
  }
};

export { scrollFieldIntoView, scrollFocusedFieldIntoView };
