import { useSyncExternalStore } from "react";
import { mathVirtualKeyboard } from "@/ui/MathLive/keyboards";

/** Room kept clear for the floating keyboard button, in px. */
const TOGGLE_HEIGHT = 56;

const subscribe = (onChange: () => void) => {
  mathVirtualKeyboard.addEventListener("geometrychange", onChange);
  return () =>
    mathVirtualKeyboard.removeEventListener("geometrychange", onChange);
};

const getInset = () => TOGGLE_HEIGHT + mathVirtualKeyboard.boundingRect.height;

/**
 * How much of the window's bottom the math keyboard and its button cover, in
 * px. The button sits on top of the open keyboard.
 */
const useKeyboardInset = (): number =>
  useSyncExternalStore(subscribe, getInset);

export default useKeyboardInset;
