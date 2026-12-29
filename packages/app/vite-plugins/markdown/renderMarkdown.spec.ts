import { renderMarkdown } from "./renderMarkdown.ts";

describe("renderMarkdown", () => {
  test("renders inline math without interpreting markdown inside it", () => {
    expect(renderMarkdown("*a* \\(x_1 * y_2 *\\) _b_")).toBe(
      "<p><em>a</em> <math-span>x_1 * y_2 *</math-span> <em>b</em></p>\n",
    );
  });

  test("renders display math spanning lines", () => {
    expect(renderMarkdown("Define\n\n\\[\nf_1 = x^*\n\\]")).toBe(
      '<p>Define</p>\n<p><math-span mode="displaystyle">\nf_1 = x^*\n</math-span></p>\n',
    );
  });

  test("escapes the math's HTML characters", () => {
    expect(renderMarkdown("\\(a<b\\)", { inline: true })).toBe(
      "<math-span>a&lt;b</math-span>",
    );
  });

  test("inline: true omits the paragraph wrapper", () => {
    expect(renderMarkdown("Root of \\(x\\), **fast**", { inline: true })).toBe(
      "Root of <math-span>x</math-span>, <strong>fast</strong>",
    );
  });
});
