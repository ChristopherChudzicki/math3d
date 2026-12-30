/**
 * Redirects math3d.org and next.math3d.org to www.math3d.org, keeping the path
 * and query (docs/adr/0011-www-canonical-host.md).
 */
const TARGET_ORIGIN = "https://www.math3d.org";

export default {
  fetch(request: Request): Response {
    const { pathname, search } = new URL(request.url);
    const isRead = request.method === "GET" || request.method === "HEAD";
    return new Response(null, {
      // Browsers turn a POST into a GET on a 301, but not on a 308.
      status: isRead ? 301 : 308,
      headers: {
        // Concatenated, not `new URL(pathname, TARGET_ORIGIN)`, which would
        // send `//evil.example` to that host.
        Location: `${TARGET_ORIGIN}${pathname}${search}`,
        // Without a lifetime, Chrome keeps a 301 with no expiry, and the
        // redirect could never be reversed for a browser that holds it.
        "Cache-Control": "max-age=3600",
      },
    });
  },
};
