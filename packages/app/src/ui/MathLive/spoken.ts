import "./mathlive";

import { convertLatexToSpeakableText } from "mathlive";

/** MathLive's spoken form of `latex`, without the SSML breaks it adds. */
const spoken = (latex: string): string =>
  convertLatexToSpeakableText(latex)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export default spoken;
