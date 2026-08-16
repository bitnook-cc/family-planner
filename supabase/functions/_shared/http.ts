const configuredAppUrl = Deno.env.get("APP_URL") ?? "http://localhost:5173";
export const appUrl = new URL(configuredAppUrl);

export function corsHeaders(request: Request) {
  const requestOrigin = request.headers.get("origin");
  const allowedOrigin = requestOrigin === appUrl.origin ? requestOrigin : appUrl.origin;
  return {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Origin": allowedOrigin,
    Vary: "Origin",
  };
}

export function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders(request) });
}

export function redirectToApp(status: "connected" | "error", reason?: string) {
  const target = new URL("/", appUrl);
  target.searchParams.set("google", status);
  if (reason) target.searchParams.set("reason", reason);
  return Response.redirect(target, 302);
}
