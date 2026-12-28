import { act, renderHook } from "@testing-library/react";
import { TYPING_PAUSE, useErrorSpeech } from "./useErrorSpeech";

interface Field {
  /** The field's error as spoken; "" for none. */
  error: string;
  text: string;
  isFocused: boolean;
}

const setup = (initial: Field) => {
  const view = renderHook(
    ({ error, text, isFocused }: Field) =>
      useErrorSpeech(error, text, isFocused),
    { initialProps: initial },
  );
  let field = initial;
  return {
    speech: () => view.result.current,
    set: (change: Partial<Field>) => {
      field = { ...field, ...change };
      view.rerender(field);
    },
  };
};

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

const SILENT = { description: "", announcement: "", invalid: false };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("an error the field has when focus comes is its description, and isn't announced", () => {
  const { speech, set } = setup({ error: "E1", text: "1+", isFocused: false });
  const described = { description: "E1", announcement: "", invalid: true };
  expect(speech()).toEqual(described);
  set({ isFocused: true });
  wait(2 * TYPING_PAUSE);
  expect(speech()).toEqual(described);
});

test("an error typed into a focused field is announced once typing pauses", () => {
  const { speech, set } = setup({ error: "", text: "1", isFocused: true });
  set({ error: "E1", text: "1+" });
  wait(TYPING_PAUSE - 1);
  // The same error after another key: the pause starts again.
  set({ text: "1++" });
  wait(TYPING_PAUSE - 1);
  expect(speech()).toEqual(SILENT);
  wait(1);
  expect(speech()).toEqual({
    description: "",
    announcement: "E1",
    invalid: true,
  });
});

test("fixing an error clears it at once, and a pending announcement with it", () => {
  const { speech, set } = setup({ error: "", text: "1", isFocused: true });
  set({ error: "E1", text: "1+" });
  wait(TYPING_PAUSE);
  set({ error: "E2", text: "1+q" });
  set({ error: "", text: "1+2" });
  expect(speech()).toEqual(SILENT);
  wait(2 * TYPING_PAUSE);
  expect(speech()).toEqual(SILENT);
});

test("an error that replaces the one described is announced, and the description goes", () => {
  const { speech, set } = setup({ error: "E1", text: "1+", isFocused: false });
  set({ isFocused: true });
  set({ error: "E2", text: "1+q" });
  wait(TYPING_PAUSE);
  expect(speech()).toEqual({
    description: "",
    announcement: "E2",
    invalid: true,
  });
  // The first error again is news too.
  set({ error: "E1", text: "1+" });
  wait(TYPING_PAUSE);
  expect(speech()).toEqual({
    description: "",
    announcement: "E1",
    invalid: true,
  });
});

test("an error that appears without focus is described, and isn't announced", () => {
  const { speech, set } = setup({ error: "", text: "a", isFocused: false });
  set({ error: "E1" });
  wait(2 * TYPING_PAUSE);
  expect(speech()).toEqual({
    description: "E1",
    announcement: "",
    invalid: true,
  });
});

// A limit, not a goal: nothing is spoken as focus leaves, and the error waits
// in the description for focus to return.
test("an error typed just before focus leaves isn't announced", () => {
  const { speech, set } = setup({ error: "", text: "1", isFocused: true });
  set({ error: "E1", text: "1+" });
  set({ isFocused: false });
  wait(2 * TYPING_PAUSE);
  expect(speech()).toEqual({
    description: "E1",
    announcement: "",
    invalid: true,
  });
});
