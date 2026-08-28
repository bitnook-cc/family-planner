import { createClient } from "npm:@supabase/supabase-js@2";
import type { User } from "npm:@supabase/supabase-js@2";

function configuredKey(jsonName: string, legacyName: string) {
  const keys = Deno.env.get(jsonName);
  if (keys) {
    const parsed = JSON.parse(keys) as Record<string, string>;
    if (parsed.default) return parsed.default;
  }
  const legacy = Deno.env.get(legacyName);
  if (!legacy) throw new Error(`Missing ${jsonName}`);
  return legacy;
}

function configuredSecretKeys() {
  const configured = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (configured) {
    const parsed = JSON.parse(configured) as Record<string, string>;
    return Object.values(parsed).filter(Boolean);
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return legacy ? [legacy] : [];
}

function supabaseUrl() {
  const value = Deno.env.get("SUPABASE_URL");
  if (!value) throw new Error("Missing SUPABASE_URL");
  return value;
}

export function adminClient() {
  return createClient(
    supabaseUrl(),
    configuredKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

export function isServiceRequest(request: Request) {
  const presentedKey = request.headers.get("apikey");
  return Boolean(presentedKey && configuredSecretKeys().includes(presentedKey));
}

export async function authenticatedUser(request: Request): Promise<User | null> {
  const authorization = request.headers.get("authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return null;

  const client = createClient(
    supabaseUrl(),
    configuredKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { data, error } = await client.auth.getUser(token);
  return error ? null : data.user;
}
