import type { MathfieldElement } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import { showNotice } from "@/ui/Toast/toasts";
import { ACCEPTED_CHARS } from "./acceptedChars";
import { TEXT_CHARS } from "./atoms";
import type { Refusal } from "./grammarVeto";

const TEXT_CHAR = new RegExp(`^[${TEXT_CHARS}]$`);

/**
 * Whether math can't hold `character` anywhere. A bar can be in math, as a
 * fence, though the grammar refuses it alone.
 */
const isNeverMath = (character: string) =>
  character !== "|" &&
  !ACCEPTED_CHARS.has(character) &&
  !checkGrammar(character).ok;

/** What to say of a refusal in a field in `mode`, or null for nothing. */
const refusalMessage = (
  mode: MathfieldElement["mode"],
  { character }: Refusal,
): string | null => {
  // A second space: nothing worth a message.
  if (character === " ") return null;
  if (character !== null) {
    if (mode === "text") {
      if (!TEXT_CHAR.test(character)) {
        return "Text here can hold only the letters a–z, digits and spaces.";
      }
    } else if (/^['’′″]$/.test(character)) {
      return "Primes aren’t supported. For a derivative, type diff.";
    } else if (isNeverMath(character)) {
      return `Math can’t contain “${character}”.`;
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
