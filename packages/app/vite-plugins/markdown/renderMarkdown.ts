import { marked } from "marked";

const MATH = [
  { regex: /\\\((.*?)\\\)/g, open: "<math-span>" },
  { regex: /\\\[([\s\S]*?)\\\]/g, open: '<math-span mode="displaystyle">' },
] as const;
const PLACEHOLDER = /MATHPLACEHOLDER(\d+)X/g;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Renders markdown whose \( \) and \[ \] spans are LaTeX, each to MathLive's
 * `<math-span>` element, for the browser to typeset. The math is swapped for
 * inert placeholders before markdown parsing, so markdown syntax inside it
 * (`_`, `*`, `\`) is never interpreted.
 */
const renderMarkdown = (markdown: string, { inline = false } = {}) => {
  const math: string[] = [];
  const masked = MATH.reduce(
    (text, { regex, open }) =>
      text.replace(regex, (_match, latex: string) => {
        math.push(`${open}${escapeHtml(latex)}</math-span>`);
        return `MATHPLACEHOLDER${math.length - 1}X`;
      }),
    markdown,
  );
  const html = inline
    ? marked.parseInline(masked, { async: false })
    : marked.parse(masked, { async: false });
  return html.replace(PLACEHOLDER, (_match, i: string) => math[Number(i)]);
};

export { renderMarkdown };
