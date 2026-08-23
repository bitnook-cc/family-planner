import { corsHeaders as supabaseCorsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createOriginPolicy } from "./origins.ts";

const originPolicy = createOriginPolicy(
  Deno.env.get("APP_URL") ?? "http://localhost:5173",
  Deno.env.get("ALLOWED_ORIGINS"),
);

export const appUrl = originPolicy.appUrl;

export function isAllowedRequestOrigin(request: Request) {
  return originPolicy.isRequestAllowed(request);
}

export function appOriginForRequest(request: Request) {
  return originPolicy.appOriginForRequest(request);
}

export function corsHeaders(request: Request) {
  const headers = new Headers(supabaseCorsHeaders);
  const allowedOrigin = originPolicy.allowedOrigin(request.headers.get("origin"));

  headers.delete("Access-Control-Allow-Origin");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Vary", "Origin");
  if (allowedOrigin) headers.set("Access-Control-Allow-Origin", allowedOrigin);

  return headers;
}

export function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders(request) });
}

export function redirectToApp(
  status: "connected" | "error",
  options: { reason?: string; origin?: string | null } = {},
) {
  const targetOrigin = originPolicy.allowedOrigin(options.origin ?? null) ?? appUrl.origin;
  const target = new URL("/", targetOrigin);
  target.searchParams.set("google", status);
  if (options.reason) target.searchParams.set("reason", options.reason);
  return Response.redirect(target, 302);
}
