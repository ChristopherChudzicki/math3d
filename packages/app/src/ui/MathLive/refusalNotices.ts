import type { MathfieldElement } from "@math3d/math-live";
import { showNotice } from "@/ui/Toast/toasts";
import isInNotice from "@/ui/Toast/isInNotice";
import type { Refusal } from "./grammarVeto";

/** What to say of a refusal in a field in `mode`, or null for nothing. */
const refusalMessage = (
  mode: MathfieldElement["mode"],
  { character }: Refusal,
): string | null => {
  if (character === null) {
    return "That edit isn’t supported here, so it was undone.";
  }
  // No notice: in math a space does nothing and a backslash is cancelled
  // (`vetoLatexMode`), both silently.
  if (character === " " || character === "\\") return null;
  if (mode === "text") {
    return "Text here can hold only the letters a–z, digits and spaces.";
  }
  if (/^['’′″]$/.test(character)) {
    return "Primes aren’t supported. For a derivative, type diff.";
  }
  if (character === "×") {
    return "For a product, type *. For a cross product, type cross(a,b).";
  }
  return `“${character}” can’t go here.`;
};

type RefusalNotices = {
  show: (refusal: Refusal) => void;
  /** Closes this field's notice, if open. */
  stop: () => void;
};

/**
 * Says beside `mf` why an edit of it was refused, until the field loses focus,
 * unless focus goes to the notice, whose text can be selected.
 */
const refusalNotices = (mf: MathfieldElement): RefusalNotices => {
  let close: (() => void) | undefined;
  const stop = () => close?.();
  const handleBlur = (event: FocusEvent) => {
    // On touch screens MathLive first fires a blur of its own, which doesn't say
    // where focus goes. The browser's follows.
    if (event.isTrusted && !isInNotice(event.relatedTarget)) stop();
  };
  mf.addEventListener("blur", handleBlur);
  return {
    show: (refusal) => {
      const description = refusalMessage(mf.mode, refusal);
      if (description) close = showNotice({ description, anchor: mf });
    },
    stop: () => {
      stop();
      mf.removeEventListener("blur", handleBlur);
    },
  };
};

export { refusalNotices };
