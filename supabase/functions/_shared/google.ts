const calendarScopes = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.calendars",
];

interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
}

export interface GoogleCalendarEntry {
  id: string;
  summary: string;
  accessRole: "freeBusyReader" | "reader" | "writer" | "owner";
  backgroundColor?: string;
  primary?: boolean;
}

export interface GoogleCalendarEventEntry {
  etag?: string;
  description?: string;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string; timeZone?: string };
  attendees?: { email?: string; responseStatus?: string; displayName?: string }[];
  reminders?: { useDefault?: boolean; overrides?: { method: string; minutes: number }[] };
  hangoutLink?: string;
  id: string;
  summary?: string;
  status?: "confirmed" | "tentative" | "cancelled";
  location?: string;
  htmlLink?: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
  extendedProperties?: { shared?: Record<string, string> };
}

export interface GoogleCalendarEventInput {
  id?: string;
  status?: "confirmed";
  colorId?: string;
  attendees?: { email?: string; displayName?: string; responseStatus?: string }[];
  reminders?: { useDefault: boolean; overrides?: { method: string; minutes: number }[] };
  transparency?: "opaque" | "transparent";
  description?: string;
  recurrence?: string[];
  summary: string;
  location?: string;
  start: { date?: string | null; dateTime?: string | null; timeZone?: string | null };
  end: { date?: string | null; dateTime?: string | null; timeZone?: string | null };
  extendedProperties?: { shared?: Record<string, string>; private?: Record<string, string> };
}

export type SendUpdates = "all" | "externalOnly" | "none";

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

export function googleAuthorizationUrl(state: string, loginHint?: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", requiredEnvironment("GOOGLE_OAUTH_CLIENT_ID"));
  url.searchParams.set("redirect_uri", requiredEnvironment("GOOGLE_OAUTH_REDIRECT_URI"));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", calendarScopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  // The adult is already signed in to Homebase with Google: skip the account chooser.
  if (loginHint) url.searchParams.set("login_hint", loginHint);
  return url.toString();
}

async function tokenRequest(parameters: URLSearchParams) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: parameters,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    throw new GoogleTokenError(response.status, typeof body?.error === "string" ? body.error : null);
  }
  return (await response.json()) as GoogleTokenResponse;
}

/**
 * Google refused to issue a token. `invalid_grant` means the stored
 * authorisation expired or was revoked: the adult must reconnect Google.
 */
export class GoogleTokenError extends Error {
  constructor(public status: number, public code: string | null) {
    super(`Google token exchange failed (${status}${code ? `: ${code}` : ""})`);
  }

  get needsReconnect() {
    return this.code === "invalid_grant" || this.code === "unauthorized_client" || this.status === 401;
  }
}

export function exchangeAuthorizationCode(code: string) {
  return tokenRequest(
    new URLSearchParams({
      client_id: requiredEnvironment("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: requiredEnvironment("GOOGLE_OAUTH_CLIENT_SECRET"),
      code,
      grant_type: "authorization_code",
      redirect_uri: requiredEnvironment("GOOGLE_OAUTH_REDIRECT_URI"),
    }),
  );
}

export function refreshGoogleAccessToken(refreshToken: string) {
  return tokenRequest(
    new URLSearchParams({
      client_id: requiredEnvironment("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: requiredEnvironment("GOOGLE_OAUTH_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  );
}

export async function googleAccountEmail(accessToken: string) {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error("Google account identity could not be loaded");
  const profile = (await response.json()) as { email?: string };
  if (!profile.email) throw new Error("Google account did not return an email address");
  return profile.email;
}

export async function listGoogleCalendars(accessToken: string) {
  const calendars: GoogleCalendarEntry[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL("https://www.googleapis.com/calendar/v3/users/me/calendarList");
    url.searchParams.set("maxResults", "250");
    url.searchParams.set("showHidden", "true");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`Google Calendar list failed (${response.status})`);
    const page = (await response.json()) as {
      items?: GoogleCalendarEntry[];
      nextPageToken?: string;
    };
    calendars.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);

  return calendars;
}

export async function createGoogleCalendar(
  accessToken: string,
  summary: string,
  timeZone: string,
) {
  const response = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ summary, timeZone }),
  });
  if (!response.ok) throw new Error(`Google Calendar creation failed (${response.status})`);
  return (await response.json()) as { id: string; summary: string; timeZone?: string };
}

export async function listGoogleCalendarEvents(
  accessToken: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
  timeZone: string,
) {
  const events: GoogleCalendarEventEntry[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    );
    url.searchParams.set("timeMin", timeMin);
    url.searchParams.set("timeMax", timeMax);
    url.searchParams.set("timeZone", timeZone);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("showDeleted", "false");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("maxResults", "2500");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`Google Calendar events failed (${response.status})`);
    const page = (await response.json()) as {
      items?: GoogleCalendarEventEntry[];
      nextPageToken?: string;
    };
    events.push(...(page.items ?? []).filter((event) => event.status !== "cancelled"));
    pageToken = page.nextPageToken;
  } while (pageToken);

  return events;
}

export async function insertGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: GoogleCalendarEventInput,
  sendUpdates?: SendUpdates,
) {
  const url = new URL(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
  );
  if (sendUpdates) url.searchParams.set("sendUpdates", sendUpdates);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(event),
  });
  if (response.status === 409 && event.id) return getGoogleCalendarEvent(accessToken, calendarId, event.id);
  if (!response.ok) throw new Error(`Google Calendar event creation failed (${response.status})`);
  return (await response.json()) as GoogleCalendarEventEntry;
}

export class CalendarApiError extends Error {
  constructor(public status: number) { super(`Google Calendar request failed (${status})`); }
}

export async function getGoogleCalendarEvent(token: string, calendarId: string, eventId: string) {
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new CalendarApiError(response.status);
  return await response.json() as GoogleCalendarEventEntry;
}

export async function mutateGoogleCalendarEvent(token: string, calendarId: string, eventId: string, etag: string, patch?: GoogleCalendarEventInput, sendUpdates: SendUpdates = "all") {
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=${sendUpdates}`, {
    method: patch ? "PATCH" : "DELETE",
    headers: { Authorization: `Bearer ${token}`, "If-Match": etag, "Content-Type": "application/json" },
    ...(patch ? { body: JSON.stringify(patch) } : {}),
  });
  if (!response.ok) throw new CalendarApiError(response.status);
  return patch ? await response.json() as GoogleCalendarEventEntry : null;
}

function eventsUrl(calendarId: string, eventId?: string) {
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  return new URL(eventId ? `${base}/${encodeURIComponent(eventId)}` : base);
}

/**
 * Writes the full event under a fixed id: replaces it when it exists (also
 * restoring a deleted one) and creates it otherwise. Safe to retry.
 */
export async function putGoogleCalendarEvent(token: string, calendarId: string, event: GoogleCalendarEventInput & { id: string }) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const url = eventsUrl(calendarId, event.id);
  url.searchParams.set("sendUpdates", "none");
  const replaced = await fetch(url, { method: "PUT", headers, body: JSON.stringify(event) });
  if (replaced.ok) return await replaced.json() as GoogleCalendarEventEntry;
  if (replaced.status !== 404) throw new CalendarApiError(replaced.status);
  const created = await fetch(eventsUrl(calendarId), { method: "POST", headers, body: JSON.stringify(event) });
  if (!created.ok) throw new CalendarApiError(created.status);
  return await created.json() as GoogleCalendarEventEntry;
}

/** Deletes an event without notifying guests; an already deleted event is fine. */
export async function deleteGoogleCalendarEvent(token: string, calendarId: string, eventId: string) {
  const url = eventsUrl(calendarId, eventId);
  url.searchParams.set("sendUpdates", "none");
  const response = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok && ![404, 410].includes(response.status)) throw new CalendarApiError(response.status);
}

/** Ids of live events carrying a private extended property, mapped to its value. */
export async function listTaggedGoogleCalendarEvents(token: string, calendarId: string, property: string) {
  const tagged = new Map<string, string>();
  let pageToken: string | undefined;
  do {
    const url = eventsUrl(calendarId);
    url.searchParams.set("maxResults", "2500");
    url.searchParams.set("showDeleted", "false");
    url.searchParams.set("fields", "items(id,status,extendedProperties/private),nextPageToken");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new CalendarApiError(response.status);
    const page = await response.json() as {
      items?: { id: string; status?: string; extendedProperties?: { private?: Record<string, string> } }[];
      nextPageToken?: string;
    };
    for (const item of page.items ?? []) {
      const value = item.extendedProperties?.private?.[property];
      if (value && item.status !== "cancelled") tagged.set(item.id, value);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return tagged;
}

/**
 * Incremental change check. Without a sync token it lists everything once to
 * obtain one. Throws CalendarApiError(410) when Google expired the token.
 */
export async function listGoogleCalendarChanges(token: string, calendarId: string, syncToken?: string | null) {
  let pageToken: string | undefined;
  let changed = !syncToken;
  do {
    const url = eventsUrl(calendarId);
    url.searchParams.set("maxResults", "2500");
    url.searchParams.set("showDeleted", "true");
    url.searchParams.set("fields", syncToken ? "items(id),nextPageToken,nextSyncToken" : "nextPageToken,nextSyncToken");
    if (syncToken) url.searchParams.set("syncToken", syncToken);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new CalendarApiError(response.status);
    const page = await response.json() as { items?: unknown[]; nextPageToken?: string; nextSyncToken?: string };
    if (page.items?.length) changed = true;
    pageToken = page.nextPageToken;
    if (!pageToken) return { changed, nextSyncToken: page.nextSyncToken ?? null };
  } while (pageToken);
  return { changed, nextSyncToken: null };
}

/** Registers a push channel for a calendar's events (Google caps the lifetime at a few weeks). */
export async function watchGoogleCalendarEvents(
  token: string,
  calendarId: string,
  channel: { id: string; address: string; token: string; ttlSeconds: number },
) {
  const url = new URL(`${eventsUrl(calendarId).toString()}/watch`);
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: channel.id,
      type: "web_hook",
      address: channel.address,
      token: channel.token,
      params: { ttl: String(channel.ttlSeconds) },
    }),
  });
  if (!response.ok) throw new CalendarApiError(response.status);
  const result = await response.json() as { id: string; resourceId: string; expiration?: string };
  return {
    id: result.id,
    resourceId: result.resourceId,
    expiresAt: new Date(result.expiration ? Number(result.expiration) : Date.now() + channel.ttlSeconds * 1000),
  };
}

/** Stops a push channel. A channel Google no longer knows is already stopped. */
export async function stopGoogleChannel(token: string, id: string, resourceId: string) {
  const response = await fetch("https://www.googleapis.com/calendar/v3/channels/stop", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id, resourceId }),
  });
  if (!response.ok && ![404, 410].includes(response.status)) throw new CalendarApiError(response.status);
}

export function grantedScopes(scope?: string) {
  return (scope ?? calendarScopes.join(" ")).split(" ").filter(Boolean);
}
