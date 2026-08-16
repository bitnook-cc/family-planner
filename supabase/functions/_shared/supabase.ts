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
