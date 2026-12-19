import { createHomebaseClient } from "@homebase/core";
import { debugEnabled, debugFetch } from "../../lib/debug";

export const supabase = createHomebaseClient({
  url: import.meta.env.VITE_SUPABASE_URL,
  publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  fetch: debugEnabled ? debugFetch : undefined,
});

export const isSupabaseConfigured = supabase !== null;
