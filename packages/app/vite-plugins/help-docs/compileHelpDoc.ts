import { normalizePath } from "vite";
import path from "node:path";
import * as yup from "yup";
import { HELP_GROUPS } from "../../src/app/pages/HelpPage/groups.ts";
import type { HelpGroup } from "../../src/app/pages/HelpPage/groups.ts";
import type { HelpDoc } from "../../src/app/pages/HelpPage/types.ts";
import type { MarkdownSource } from "../markdown/plugin.ts";
import { renderMarkdown } from "../markdown/renderMarkdown.ts";

/**
 * Builds the `compile` function for Help docs: validates the front matter and
 * renders its fields to HTML.
 */
const compileHelpDoc = ({ docsRoot }: { docsRoot: string }) => {
  const schema = yup
    .object({
      name: yup.string().required(),
      latex: yup.string().required(),
      keyboard: yup.string().required(),
      summary: yup.string().required(),
      tags: yup
        .array()
        .of(yup.mixed<HelpGroup>().oneOf(HELP_GROUPS).required())
        .min(1)
        .required(),
    })
    .noUnknown()
    .required();

  return ({ file, frontmatter, body }: MarkdownSource): HelpDoc => {
    // Without `strict`, yup ignores unknown keys instead of rejecting them.
    const meta = schema.validateSync(frontmatter, { strict: true });
    const detailsHtml = renderMarkdown(body);
    return {
      id: path.posix
        .relative(normalizePath(docsRoot), file)
        .replace(/\.md$/, ""),
      tags: meta.tags,
      keyboard: meta.keyboard,
      latex: meta.latex,
      summaryHtml: renderMarkdown(meta.summary, { inline: true }),
      ...(detailsHtml && { detailsHtml }),
    };
  };
};

export { compileHelpDoc };
