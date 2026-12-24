import type { MathfieldElement } from "mathlive";
import { showNotice } from "@/ui/Toast/toasts";
import type { Refusal } from "./grammarVeto";

/** What to say of a refusal in a field in `mode`, or null for nothing. */
const refusalMessage = (
  mode: MathfieldElement["mode"],
  { character }: Refusal,
): string | null => {
  // A second space, or a backslash, which math ignores too (`vetoLatexMode`).
  if (character === " " || character === "\\") return null;
  if (character !== null) {
    if (mode === "text") {
      if (/[^a-zA-Z0-9]/.test(character)) {
        return "Text here can hold only the letters a–z, digits and spaces.";
      }
    } else if (/^['’′″]$/.test(character)) {
      return "Primes aren’t supported. For a derivative, type diff.";
    } else {
      return `“${character}” can’t go here.`;
    }
  }
  return "That edit isn’t supported here, so it was undone.";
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
