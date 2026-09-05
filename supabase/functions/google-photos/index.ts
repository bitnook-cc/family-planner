import { decryptSecret, encryptSecret } from "../_shared/crypto.ts";
import {
  recoverAmbientDevice,
  deleteAmbientDevice,
  fetchAmbientImage,
  getAmbientDevice,
  googlePhotosAccountEmail,
  googlePhotosConfigured,
  listAmbientMediaItems,
  pollAmbientDeviceToken,
  refreshAmbientAccessToken,
  requestAmbientDeviceCode,
} from "../_shared/googlePhotos.ts";
import {
  corsHeaders,
  isAllowedRequestOrigin,
  json,
} from "../_shared/http.ts";
import { adminClient, authenticatedUser } from "../_shared/supabase.ts";
import type { AmbientDevice, GooglePhotosTokenResponse } from "../_shared/googlePhotos.ts";

interface PhotoConnectionRecord {
  household_id: string;
  configured_by: string;
  device_id: string;
  request_id: string;
  display_name: string;
  provider_email: string;
  settings_uri: string;
  access_token_ciphertext: string;
  access_token_iv: string;
  refresh_token_ciphertext: string;
  refresh_token_iv: string;
  access_token_expires_at: string;
  media_sources: { id: string; displayName: string }[];
  media_sources_set: boolean;
}

interface PhotoRequest {
  action?: "status" | "begin" | "poll" | "disconnect" | "mediaItems" | "image";
  householdId?: string;
  attemptId?: string;
  mediaSourceId?: string;
  mediaToken?: string;
  pageToken?: string;
}

interface PhotoAuthorizationAttempt {
  id: string;
  user_code: string;
  verification_url: string;
  poll_interval_seconds: number;
  expires_at: string;
}

async function adultHousehold(userId: string, householdId?: string) {
  if (!householdId) throw new Error("Household is required");
  const { data, error } = await adminClient()
    .from("household_members")
    .select("household_id")
    .eq("household_id", householdId)
    .eq("user_id", userId)
    .in("role", ["owner", "adult"])
    .maybeSingle<{ household_id: string }>();
  if (error || !data) throw error ?? new Error("Adult household membership not found");
  return data.household_id;
}

async function connectionForHousehold(householdId: string) {
  const { data, error } = await adminClient()
    .from("google_photos_connections")
    .select("*")
    .eq("household_id", householdId)
    .maybeSingle<PhotoConnectionRecord>();
  if (error) throw error;
  return data;
}

async function pendingAuthorizationForUser(householdId: string, userId: string) {
  const { data, error } = await adminClient()
    .from("google_photos_oauth_attempts")
    .select("id, user_code, verification_url, poll_interval_seconds, expires_at")
    .eq("household_id", householdId)
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle<PhotoAuthorizationAttempt>();
  if (error) throw error;
  if (!data) return undefined;
  return {
    attemptId: data.id,
    userCode: data.user_code,
    verificationUrl: data.verification_url,
    intervalSeconds: data.poll_interval_seconds,
    expiresAt: data.expires_at,
  };
}

async function activeAccessToken(connection: PhotoConnectionRecord) {
  if (new Date(connection.access_token_expires_at).getTime() > Date.now() + 60_000) {
    return decryptSecret(connection.access_token_ciphertext, connection.access_token_iv);
  }
  const refreshToken = await decryptSecret(
    connection.refresh_token_ciphertext,
    connection.refresh_token_iv,
  );
  const refreshed = await refreshAmbientAccessToken(refreshToken);
  const encrypted = await encryptSecret(refreshed.access_token);
  const { error } = await adminClient().from("google_photos_connections").update({
    access_token_ciphertext: encrypted.ciphertext,
    access_token_iv: encrypted.iv,
    access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("household_id", connection.household_id);
  if (error) throw error;
  return refreshed.access_token;
}

async function refreshDevice(connection: PhotoConnectionRecord) {
  const accessToken = await activeAccessToken(connection);
  const device = await getAmbientDevice(accessToken, connection.device_id);
  const mediaSources = device.mediaSources ?? [];
  const { error } = await adminClient().from("google_photos_connections").update({
    display_name: device.displayName,
    settings_uri: device.settingsUri,
    media_sources: mediaSources,
    media_sources_set: Boolean(device.mediaSourcesSet),
    updated_at: new Date().toISOString(),
  }).eq("household_id", connection.household_id);
  if (error) throw error;
  return { connection: { ...connection, media_sources: mediaSources }, accessToken, device };
}

function statusPayload(connection?: PhotoConnectionRecord | null, device?: Awaited<ReturnType<typeof getAmbientDevice>>) {
  return {
    configured: googlePhotosConfigured(),
    connected: Boolean(connection),
    displayName: device?.displayName ?? connection?.display_name,
    providerEmail: connection?.provider_email,
    settingsUri: device?.settingsUri ?? connection?.settings_uri,
    mediaSourcesSet: device?.mediaSourcesSet ?? connection?.media_sources_set ?? false,
    mediaSources: device?.mediaSources ?? connection?.media_sources ?? [],
  };
}

Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: { Vary: "Origin" } });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const user = await authenticatedUser(request);
  if (!user) return json(request, { error: "Unauthorized" }, 401);
  const body = (await request.json().catch(() => null)) as PhotoRequest | null;
  let claimedAttempt: string | null = null;
  const claimId = crypto.randomUUID();
  let stage = "connection";

  try {
    const householdId = await adultHousehold(user.id, body?.householdId);

    if (body?.action === "status") {
      const connection = await connectionForHousehold(householdId);
      if (!connection) {
        return json(request, {
          ...statusPayload(),
          pendingAuthorization: await pendingAuthorizationForUser(householdId, user.id),
        });
      }
      const refreshed = await refreshDevice(connection);
      return json(request, statusPayload(connection, refreshed.device));
    }

    if (!googlePhotosConfigured()) {
      return json(request, { error: "Google Photos is not configured" }, 503);
    }

    if (body?.action === "begin") {
      const requestId = crypto.randomUUID();
      const displayName = "Homebase picture mode";
      const code = await requestAmbientDeviceCode(requestId, displayName);
      const encrypted = await encryptSecret(code.device_code);
      const admin = adminClient();
      await admin.from("google_photos_oauth_attempts").delete()
        .eq("household_id", householdId).eq("user_id", user.id);
      const { data, error } = await admin.from("google_photos_oauth_attempts").insert({
        household_id: householdId,
        user_id: user.id,
        request_id: requestId,
        device_code_ciphertext: encrypted.ciphertext,
        device_code_iv: encrypted.iv,
        user_code: code.user_code,
        verification_url: code.verification_url,
        poll_interval_seconds: Math.max(1, Math.min(300, code.interval || 5)),
        expires_at: new Date(Date.now() + code.expires_in * 1000).toISOString(),
      }).select("id").single<{ id: string }>();
      if (error || !data) throw error ?? new Error("Photo authorization could not be saved");
      return json(request, {
        attemptId: data.id,
        userCode: code.user_code,
        verificationUrl: code.verification_url,
        intervalSeconds: Math.max(1, Math.min(300, code.interval || 5)),
        expiresAt: new Date(Date.now() + code.expires_in * 1000).toISOString(),
      });
    }

    if (body?.action === "poll") {
      if (!body.attemptId) return json(request, { error: "Authorization attempt is required" }, 400);
      const saved = await connectionForHousehold(householdId);
      if (saved?.configured_by === user.id) return json(request, { state: "connected", ...statusPayload(saved) });
      const { data: attempt, error } = await adminClient()
        .rpc("claim_photo_attempt", { target_id: body.attemptId, target_household: householdId, target_user: user.id, claim_id: claimId })
        .maybeSingle<{
          id: string;
          request_id: string;
          device_code_ciphertext: string;
          device_code_iv: string;
          poll_interval_seconds: number;
          expires_at: string;
          last_polled_at: string | null;
          checkpoint_ciphertext: string | null;
          checkpoint_iv: string | null;
          device_checkpoint: AmbientDevice | null;
        }>();
      if (error) throw error;
      if (!attempt) return json(request, { state: "pending", intervalSeconds: 5 });
      claimedAttempt = attempt.id;
      if (new Date(attempt.expires_at).getTime() <= Date.now()) {
        await adminClient().from("google_photos_oauth_attempts").delete().eq("id", attempt.id);
        return json(request, { state: "expired" });
      }
      const earliestPoll = attempt.last_polled_at
        ? new Date(attempt.last_polled_at).getTime() + attempt.poll_interval_seconds * 1000
        : 0;
      if (earliestPoll > Date.now()) {
        return json(request, { state: "pending", intervalSeconds: attempt.poll_interval_seconds });
      }
      await adminClient().from("google_photos_oauth_attempts")
        .update({ last_polled_at: new Date().toISOString() }).eq("id", attempt.id);
      const deviceCode = await decryptSecret(
        attempt.device_code_ciphertext,
        attempt.device_code_iv,
      );
      stage = "authorization";
      const polled = attempt.checkpoint_ciphertext && attempt.checkpoint_iv
        ? { response: new Response(null, { status: 200 }), body: JSON.parse(await decryptSecret(attempt.checkpoint_ciphertext, attempt.checkpoint_iv)) as GooglePhotosTokenResponse & { error?: string } }
        : await pollAmbientDeviceToken(deviceCode);
      if (!polled.response.ok) {
        if (polled.body.error === "authorization_pending" || polled.body.error === "slow_down") {
          const interval = polled.body.error === "slow_down"
            ? Math.min(300, attempt.poll_interval_seconds + 5)
            : attempt.poll_interval_seconds;
          if (interval !== attempt.poll_interval_seconds) {
            await adminClient().from("google_photos_oauth_attempts")
              .update({ poll_interval_seconds: interval }).eq("id", attempt.id);
          }
          return json(request, { state: "pending", intervalSeconds: interval });
        }
        if (["access_denied", "expired_token"].includes(polled.body.error ?? "")) {
          await adminClient().from("google_photos_oauth_attempts").delete().eq("id", attempt.id);
          return json(request, { state: polled.body.error === "access_denied" ? "denied" : "expired" });
        }
        throw new Error(`Google Photos authorization failed (${polled.response.status})`);
      }
      if (!polled.body.refresh_token) throw new Error("Google Photos did not return a refresh token");
      const approvedRefreshToken = polled.body.refresh_token;
      if (attempt.checkpoint_ciphertext) {
        // The approved device code is single-use. Resume with the stored refresh
        // token instead of treating an old access token as newly issued.
        const refreshed = await refreshAmbientAccessToken(polled.body.refresh_token);
        polled.body = { ...polled.body, ...refreshed, refresh_token: refreshed.refresh_token ?? polled.body.refresh_token };
      }
      if (!attempt.checkpoint_ciphertext) {
        const checkpoint = await encryptSecret(JSON.stringify(polled.body));
        const { error } = await adminClient().from("google_photos_oauth_attempts").update({
          checkpoint_ciphertext: checkpoint.ciphertext, checkpoint_iv: checkpoint.iv,
          expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
        }).eq("id", attempt.id).eq("lease_id", claimId);
        if (error) throw error;
      }

      stage = "device setup";
      const device = attempt.device_checkpoint ?? await recoverAmbientDevice(
        polled.body.access_token,
        attempt.request_id,
        "Homebase picture mode",
      );
      if (!attempt.device_checkpoint) {
        const { error } = await adminClient().from("google_photos_oauth_attempts")
          .update({ device_checkpoint: device }).eq("id", attempt.id).eq("lease_id", claimId);
        if (error) throw error;
      }
      stage = "account lookup";
      const providerEmail = await googlePhotosAccountEmail(polled.body.access_token);
      const accessToken = await encryptSecret(polled.body.access_token);
      const refreshToken = await encryptSecret(polled.body.refresh_token ?? approvedRefreshToken);
      stage = "saving connection";
      const { error: saveError } = await adminClient().from("google_photos_connections").upsert({
        household_id: householdId,
        configured_by: user.id,
        device_id: device.id,
        request_id: attempt.request_id,
        display_name: device.displayName,
        provider_email: providerEmail,
        settings_uri: device.settingsUri,
        access_token_ciphertext: accessToken.ciphertext,
        access_token_iv: accessToken.iv,
        refresh_token_ciphertext: refreshToken.ciphertext,
        refresh_token_iv: refreshToken.iv,
        access_token_expires_at: new Date(Date.now() + polled.body.expires_in * 1000).toISOString(),
        granted_scopes: (polled.body.scope ?? "").split(" ").filter(Boolean),
        media_sources: device.mediaSources ?? [],
        media_sources_set: Boolean(device.mediaSourcesSet),
        updated_at: new Date().toISOString(),
      }, { onConflict: "household_id" });
      if (saveError) throw saveError;
      await adminClient().from("google_photos_oauth_attempts").delete().eq("id", attempt.id);
      const savedConnection = await connectionForHousehold(householdId);
      return json(request, { state: "connected", ...statusPayload(savedConnection, device) });
    }

    const connection = await connectionForHousehold(householdId);
    if (!connection) return json(request, { error: "Google Photos is not connected" }, 409);

    if (body?.action === "disconnect") {
      try {
        await deleteAmbientDevice(await activeAccessToken(connection), connection.device_id);
      } catch (error) {
        console.warn(error instanceof Error ? error.message : "Google Photos device cleanup failed");
      }
      const { error } = await adminClient().from("google_photos_connections")
        .delete().eq("household_id", householdId);
      if (error) throw error;
      return json(request, statusPayload());
    }

    if (body?.action === "mediaItems") {
      const refreshed = await refreshDevice(connection);
      if (!refreshed.device.mediaSourcesSet) {
        return json(request, { error: "No Google Photos albums are selected" }, 409);
      }
      const mediaSourceId = body.mediaSourceId?.trim();
      if (mediaSourceId) {
        const source = (refreshed.device.mediaSources ?? []).find(({ id }) => id === mediaSourceId);
        if (!source || source.id === "highlights") {
          return json(request, { error: "Photo source is not available" }, 400);
        }
      }
      const result = await listAmbientMediaItems(
        refreshed.accessToken,
        connection.device_id,
        mediaSourceId,
        body.pageToken,
      );
      const mediaItems = await Promise.all((result.mediaItems ?? []).map(async (item) => {
        const encrypted = await encryptSecret(JSON.stringify({ householdId, baseUrl: item.mediaFile.baseUrl, expiresAt: Date.now() + 55 * 60_000 }));
        return {
          id: item.id,
          createTime: item.createTime,
          mimeType: item.mediaFile.mimeType,
          width: item.mediaFile.mediaFileMetadata?.width,
          height: item.mediaFile.mediaFileMetadata?.height,
          mediaToken: `${encrypted.iv}.${encrypted.ciphertext}`,
        };
      }));
      return json(request, { mediaItems, nextPageToken: result.nextPageToken });
    }

    if (body?.action === "image") {
      const [iv, ciphertext] = body.mediaToken?.split(".") ?? [];
      if (!iv || !ciphertext) return json(request, { error: "Photo is required" }, 400);
      const media = JSON.parse(await decryptSecret(ciphertext, iv)) as { householdId: string; baseUrl: string; expiresAt: number };
      if (media.householdId !== householdId || media.expiresAt < Date.now()) return json(request, { error: "This photo has expired. Refresh picture mode." }, 403);
      const source = await fetchAmbientImage(
        await activeAccessToken(connection),
        media.baseUrl,
      );
      const headers = corsHeaders(request);
      headers.set("Content-Type", source.headers.get("Content-Type") ?? "image/jpeg");
      headers.set("Cache-Control", "private, max-age=3300");
      return new Response(source.body, { status: 200, headers });
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Google Photos function failed");
    return json(request, { error: `Google Photos ${stage} failed. Retry or reconnect from Settings.` }, 502);
  } finally {
    if (claimedAttempt) await adminClient().from("google_photos_oauth_attempts")
      .update({ lease_until: null, lease_id: null }).eq("id", claimedAttempt).eq("lease_id", claimId);
  }
});
