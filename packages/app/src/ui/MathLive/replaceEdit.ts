/**
 * Cancels the edit a `beforeinput` announces and runs `edit` in its place,
 * once the event is over. MathLive fires no `input` for a change made while
 * it dispatches `beforeinput`, so the app would not hear of one made here.
 */
const replaceEdit = (event: InputEvent, edit: () => void) => {
  event.preventDefault();
  queueMicrotask(edit);
};

export { replaceEdit };
