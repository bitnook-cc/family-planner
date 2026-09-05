const ambientScope = "https://www.googleapis.com/auth/photosambient.mediaitems";

export interface GooglePhotosTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
}

export interface AmbientMediaSource {
  id: string;
  displayName: string;
}

export interface AmbientDevice {
  id: string;
  displayName: string;
  mediaSources?: AmbientMediaSource[];
  settingsUri: string;
  mediaSourcesSet?: boolean;
  pollingConfig?: { pollInterval?: string };
}

export interface AmbientMediaItem {
  id: string;
  createTime?: string;
  mediaFile: {
    baseUrl: string;
    mimeType: string;
    mediaFileMetadata?: { width?: number; height?: number };
  };
}

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

export function googlePhotosConfigured() {
  return Boolean(
    Deno.env.get("GOOGLE_PHOTOS_CLIENT_ID") &&
      Deno.env.get("GOOGLE_PHOTOS_CLIENT_SECRET"),
  );
}

export async function requestAmbientDeviceCode(requestId: string, displayName: string) {
  const response = await fetch("https://oauth2.googleapis.com/device/code", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: requiredEnvironment("GOOGLE_PHOTOS_CLIENT_ID"),
      scope: `email profile ${ambientScope}`,
      state: JSON.stringify({ requestId, displayName }),
    }),
  });
  if (!response.ok) throw new Error(`Google Photos device authorization failed (${response.status})`);
  return (await response.json()) as {
    device_code: string;
    user_code: string;
    verification_url: string;
    expires_in: number;
    interval: number;
  };
}

export async function pollAmbientDeviceToken(deviceCode: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnvironment("GOOGLE_PHOTOS_CLIENT_ID"),
      client_secret: requiredEnvironment("GOOGLE_PHOTOS_CLIENT_SECRET"),
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    }),
  });
  const body = (await response.json().catch(() => ({}))) as GooglePhotosTokenResponse & {
    error?: string;
  };
  return { response, body };
}

export async function refreshAmbientAccessToken(refreshToken: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnvironment("GOOGLE_PHOTOS_CLIENT_ID"),
      client_secret: requiredEnvironment("GOOGLE_PHOTOS_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) throw new Error(`Google Photos token refresh failed (${response.status})`);
  return (await response.json()) as GooglePhotosTokenResponse;
}

export async function googlePhotosAccountEmail(accessToken: string) {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error("Google Photos account identity could not be loaded");
  const profile = (await response.json()) as { email?: string };
  if (!profile.email) throw new Error("Google Photos account did not return an email address");
  return profile.email;
}

export class AmbientApiError extends Error {
  constructor(public status: number) { super(`Google Photos Ambient API failed (${status})`); }
}

async function ambientRequest<T>(accessToken: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://photosambient.googleapis.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    throw new AmbientApiError(response.status);
  }
  return (await response.json()) as T;
}

export function createAmbientDevice(
  accessToken: string,
  requestId: string,
  displayName: string,
) {
  return ambientRequest<AmbientDevice>(
    accessToken,
    `/devices?requestId=${encodeURIComponent(requestId)}`,
    { method: "POST", body: JSON.stringify({ displayName }) },
  );
}

export function getAmbientDevice(accessToken: string, deviceId: string) {
  return ambientRequest<AmbientDevice>(
    accessToken,
    `/devices/${encodeURIComponent(deviceId)}`,
  );
}

export async function recoverAmbientDevice(accessToken: string, requestId: string, displayName: string) {
  try { return await createAmbientDevice(accessToken, requestId, displayName); }
  catch (error) {
    if (!(error instanceof AmbientApiError) || error.status !== 409) throw error;
    // Google documents requestId deletion for an orphan whose create response was lost.
    // This is only the unsaved device belonging to this authorization attempt.
    await deleteAmbientDevice(accessToken, requestId);
    return createAmbientDevice(accessToken, requestId, displayName);
  }
}

export async function deleteAmbientDevice(accessToken: string, deviceId: string) {
  const response = await fetch(
    `https://photosambient.googleapis.com/v1/devices/${encodeURIComponent(deviceId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(`Google Photos device removal failed (${response.status})`);
  }
}

export function listAmbientMediaItems(
  accessToken: string,
  deviceId: string,
  mediaSourceId?: string,
  pageToken?: string,
) {
  const url = new URL("https://photosambient.googleapis.com/v1/mediaItems");
  url.searchParams.set("deviceId", deviceId);
  url.searchParams.set("pageSize", "100");
  if (mediaSourceId) url.searchParams.set("mediaSourceId", mediaSourceId);
  if (pageToken) url.searchParams.set("pageToken", pageToken);
  return ambientRequest<{ mediaItems?: AmbientMediaItem[]; nextPageToken?: string }>(
    accessToken,
    `/mediaItems${url.search}`,
  );
}

export async function fetchAmbientImage(accessToken: string, baseUrl: string) {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".googleusercontent.com")) {
    throw new Error("Invalid Google Photos media URL");
  }
  const response = await fetch(`${baseUrl}=w2560-h2560`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Google Photos media fetch failed (${response.status})`);
  return response;
}
