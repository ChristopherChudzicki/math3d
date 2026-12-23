import type { MathfieldElement } from "mathlive";
import { checkGrammar } from "@math3d/math-grammar";
import { showNotice } from "@/ui/Toast/toasts";
import { ACCEPTED_CHARS } from "./acceptedChars";
import { TEXT_CHARS } from "./atoms";
import type { Refusal } from "./grammarVeto";

const TEXT_CHAR = new RegExp(`^[${TEXT_CHARS}]$`);

/**
 * Whether no math holds `character`: not so for a "(" or a bar refused only
 * where it was typed.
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
  // A second space changes nothing worth a message.
  if (character === " ") return null;
  if (character !== null) {
    if (mode === "text") {
      if (!TEXT_CHAR.test(character)) {
        return "Text here can hold only the letters a–z, digits and spaces.";
      }
    } else if (/^['′″]$/.test(character)) {
      return "Primes aren’t supported. For a derivative, type diff.";
    } else if (isNeverMath(character)) {
      return `Math can’t contain “${character}”.`;
    }
  }
  return "That edit isn’t supported here, so it was undone.";
};

type RefusalNotices = {
  show: (refusal: Refusal) => void;
  /** Closes the notice, if one of this field's is open. */
  stop: () => void;
};

/** Says beside `mf` why an edit of it was refused. */
const refusalNotices = (mf: MathfieldElement): RefusalNotices => {
  let close: (() => void) | undefined;
  return {
    show: (refusal) => {
      const description = refusalMessage(mf.mode, refusal);
      if (description) close = showNotice({ description, anchor: mf });
    },
    stop: () => close?.(),
  };
};

export { refusalNotices };
