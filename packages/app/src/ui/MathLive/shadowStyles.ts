const sheets = new Map<string, CSSStyleSheet>();

/**
 * Adds `css` to the shadow root of `host`, one of MathLive's elements. Page
 * CSS reaches only the host and its named parts, not the markup inside.
 */
const adoptStyles = (host: Element, css: string) => {
  const root = host.shadowRoot;
  if (!root) return;
  let sheet = sheets.get(css);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    sheets.set(css, sheet);
  }
  if (root.adoptedStyleSheets.includes(sheet)) return;
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
};

export { adoptStyles };
