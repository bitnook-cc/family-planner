import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface HomebaseClientOptions {
  url?: string;
  publishableKey?: string;
  /** Replaces fetch, e.g. to trace requests in debug mode. */
  fetch?: typeof fetch;
}

/**
 * Every Homebase app talks to the same Supabase project with the browser-safe
 * publishable key; Row Level Security keeps each household's data apart.
 * Returns null when the app runs without a backend (the local demo).
 */
export function createHomebaseClient({ url, publishableKey, fetch }: HomebaseClientOptions): SupabaseClient | null {
  const trimmedUrl = url?.trim();
  const trimmedKey = publishableKey?.trim();
  if (!trimmedUrl || !trimmedKey) return null;
  return createClient(trimmedUrl, trimmedKey, {
    auth: { detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
    ...(fetch ? { global: { fetch } } : {}),
  });
}
