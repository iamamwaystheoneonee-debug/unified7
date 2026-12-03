interface Env {
  /** HTTPS origin of the existing UNIFIED7 Node/Express service. Store as a Worker secret. */
  ORIGIN_URL: string;
}

const HEALTH_PATH = "/_cloudflare/edge-health";

function resolveOrigin(value: string): URL {
  let origin: URL;
  try {
    origin = new URL(value);
  } catch {
    throw new Error("ORIGIN_URL must be a valid absolute URL");
  }

  if (origin.protocol !== "https:" || origin.username || origin.password) {
    throw new Error("ORIGIN_URL must use HTTPS and must not contain credentials");
  }

  return origin;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incoming = new URL(request.url);

    if (incoming.pathname === HEALTH_PATH) {
      return Response.json({
        service: "unified7-cloudflare-edge",
        status: "edge-online",
        upstreamConfigured: Boolean(env.ORIGIN_URL),
      }, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (!env.ORIGIN_URL) {
      return Response.json(
        { error: "UNIFIED7 origin is not configured" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    let origin: URL;
    try {
      origin = resolveOrigin(env.ORIGIN_URL);
    } catch {
      return Response.json(
        { error: "UNIFIED7 origin configuration is invalid" },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Preserve the complete path, query string, method, body, cookies and
    // authorization headers. This keeps the existing Node backend authoritative.
    const upstreamUrl = new URL(incoming.pathname + incoming.search, origin);
    const forwardedRequest = new Request(upstreamUrl, request);
    const forwardedHeaders = new Headers(forwardedRequest.headers);
    forwardedHeaders.set("X-Forwarded-Host", incoming.host);
    forwardedHeaders.set("X-Forwarded-Proto", "https");
    const upstreamRequest = new Request(forwardedRequest, {
      headers: forwardedHeaders,
      redirect: "manual",
    });

    const upstreamResponse = await fetch(upstreamRequest);
    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.set("Cache-Control", "no-store");

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  },
} satisfies ExportedHandler<Env>;
