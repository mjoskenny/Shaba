export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    let pathname = url.pathname;
    if (pathname.startsWith("/make-server-16e069d6")) pathname = pathname.slice("/make-server-16e069d6".length) || "/";
    const forwardedUrl = new URL(url.toString());
    forwardedUrl.pathname = pathname;
    try {
      const { default: app } = await import("../server/index.tsx");
      if (typeof app?.fetch === "function") return app.fetch(new Request(forwardedUrl, request));
      return new Response(JSON.stringify({ error: "Admin server failed to initialize" }), { status: 503, headers: { "Content-Type": "application/json" } });
    } catch (error) {
      return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Admin server startup failed" }), { status: 503, headers: { "Content-Type": "application/json" } });
    }
  },
};
