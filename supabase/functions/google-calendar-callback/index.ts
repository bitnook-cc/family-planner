import { encryptSecret, hashState } from "../_shared/crypto.ts";
import {
  exchangeAuthorizationCode,
  googleAccountEmail,
  grantedScopes,
} from "../_shared/google.ts";
import { redirectToApp } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";

interface ExistingConnection {
  refresh_token_ciphertext: string;
  refresh_token_iv: string;
}

Deno.serve(async (request) => {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.has("error")) return redirectToApp("error", "consent_denied");
  if (!code || !state) return redirectToApp("error", "invalid_callback");

  try {
    const admin = adminClient();
    const stateHash = await hashState(state);
    const { data: oauthState, error: stateError } = await admin
      .from("google_oauth_states")
      .update({ used_at: new Date().toISOString() })
      .eq("state_hash", stateHash)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("user_id, household_id")
      .maybeSingle<{ user_id: string; household_id: string }>();
    if (stateError || !oauthState) return redirectToApp("error", "invalid_state");

    const { data: membership } = await admin
      .from("household_members")
      .select("user_id")
      .eq("user_id", oauthState.user_id)
      .eq("household_id", oauthState.household_id)
      .maybeSingle();
    if (!membership) return redirectToApp("error", "invalid_household");

    const tokens = await exchangeAuthorizationCode(code);
    const providerEmail = await googleAccountEmail(tokens.access_token);
    const accessToken = await encryptSecret(tokens.access_token);

    const { data: existing } = await admin
      .from("google_calendar_connections")
      .select("refresh_token_ciphertext, refresh_token_iv")
      .eq("user_id", oauthState.user_id)
      .maybeSingle<ExistingConnection>();

    const refreshToken = tokens.refresh_token
      ? await encryptSecret(tokens.refresh_token)
      : existing
        ? { ciphertext: existing.refresh_token_ciphertext, iv: existing.refresh_token_iv }
        : null;
    if (!refreshToken) return redirectToApp("error", "missing_refresh_token");

    const { error: upsertError } = await admin.from("google_calendar_connections").upsert(
      {
        user_id: oauthState.user_id,
        provider_email: providerEmail,
        access_token_ciphertext: accessToken.ciphertext,
        access_token_iv: accessToken.iv,
        refresh_token_ciphertext: refreshToken.ciphertext,
        refresh_token_iv: refreshToken.iv,
        access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
        granted_scopes: grantedScopes(tokens.scope),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (upsertError) throw upsertError;
    return redirectToApp("connected");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Calendar callback failed");
    return redirectToApp("error", "exchange_failed");
  }
});
