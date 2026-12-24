import type { MathfieldElement } from "mathlive";
import { showNotice } from "@/ui/Toast/toasts";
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
  // Written as `\cdot`, it would make a dot product of a cross product.
  if (character === "×") {
    return "For a product, type *. For a cross product, type cross.";
  }
  return `“${character}” can’t go here.`;
};

type RefusalNotices = {
  show: (refusal: Refusal) => void;
  /** Closes this field's notice, if open. */
  stop: () => void;
};

/** Says beside `mf` why an edit of it was refused, until the field loses focus. */
const refusalNotices = (mf: MathfieldElement): RefusalNotices => {
  let close: (() => void) | undefined;
  const stop = () => close?.();
  mf.addEventListener("blur", stop);
  return {
    show: (refusal) => {
      const description = refusalMessage(mf.mode, refusal);
      if (description) close = showNotice({ description, anchor: mf });
    },
    stop: () => {
      stop();
      mf.removeEventListener("blur", stop);
    },
  };
};

export { refusalNotices };
