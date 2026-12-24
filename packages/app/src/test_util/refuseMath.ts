import { HttpResponse } from "msw/http";

/**
 * A resolver that refuses a posted or patched scene as the API does for math
 * outside the grammar, in each given `[item id, property]`.
 */
const refuseMath =
  (...fields: [id: string, property: string][]) =>
  async ({ request }: { request: Request }) => {
    const { items } = (await request.json()) as {
      items: { id: string; type: string }[];
    };
    const detail = fields.map(([id, property]) => {
      const index = items.findIndex((item) => item.id === id);
      return {
        type: "math_grammar",
        loc: [
          ...["body", "payload", "items", index, items[index].type],
          ...["properties", property],
        ],
        msg: "Not in the grammar for stored math: reading stops at index 1.",
        ctx: { itemId: id, field: property, reason: "grammar", offset: 1 },
      };
    });
    return HttpResponse.json({ detail }, { status: 422 });
  };

export default refuseMath;
