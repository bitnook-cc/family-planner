// Pure helpers for the service worker's push and notificationclick handlers.
// Kept free of service-worker globals so they can be unit tested.

export type NotificationActionId = "done" | "snooze";

export interface HomebasePushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  alert?: boolean;
  actions?: Array<{ action?: unknown; title?: unknown }>;
  actionToken?: string;
}

export interface HomebaseNotificationData {
  url: string;
  actionToken?: string;
}

/** NotificationOptions plus fields TypeScript's DOM lib omits. */
export interface HomebaseNotificationOptions extends NotificationOptions {
  actions?: Array<{ action: NotificationActionId; title: string }>;
  vibrate?: number[];
  renotify?: boolean;
  data: HomebaseNotificationData;
}

export const alertVibratePattern = [400, 150, 400, 150, 800];

export function isNotificationAction(value: unknown): value is NotificationActionId {
  return value === "done" || value === "snooze";
}

export function notificationUrl(value: string | undefined, origin: string) {
  try {
    const url = new URL(value || "/tasks", origin);
    return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : "/tasks";
  } catch {
    return "/tasks";
  }
}

export function notificationFromPayload(payload: HomebasePushPayload, origin: string) {
  const options: HomebaseNotificationOptions = {
    body: payload.body || "You have a new household update.",
    icon: "/homebase-mark.svg",
    badge: "/homebase-mark.svg",
    tag: payload.tag,
    data: { url: notificationUrl(payload.url, origin) },
  };

  const actions = (payload.actions ?? []).flatMap((item) =>
    isNotificationAction(item.action) && typeof item.title === "string" && item.title
      ? [{ action: item.action, title: item.title.slice(0, 40) }]
      : []);
  if (actions.length && payload.actionToken) {
    options.actions = actions;
    options.data.actionToken = payload.actionToken;
  }

  if (payload.alert === true) {
    options.requireInteraction = true;
    options.tag = `alert:${payload.tag ?? "task"}`;
    options.renotify = true;
    options.vibrate = alertVibratePattern;
  }

  return { title: payload.title || "Homebase", options };
}

export function actionFailureNotification(data: HomebaseNotificationData, tag?: string) {
  const options: HomebaseNotificationOptions = {
    body: "Tap to open the task.",
    icon: "/homebase-mark.svg",
    badge: "/homebase-mark.svg",
    tag: `${tag || "homebase"}:action-failed`,
    data: { url: data.url },
  };
  return { title: "Couldn’t update — open Homebase", options };
}

export function pushActionEndpoint(supabaseUrl: string | undefined) {
  const base = supabaseUrl?.trim().replace(/\/+$/, "");
  return base ? `${base}/functions/v1/push-action` : null;
}

export async function sendNotificationAction(options: {
  endpoint: string | null;
  apiKey?: string;
  token: string;
  action: NotificationActionId;
  fetcher?: typeof fetch;
}) {
  if (!options.endpoint) return false;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const apiKey = options.apiKey?.trim();
  if (apiKey) headers.apikey = apiKey;
  try {
    const response = await (options.fetcher ?? fetch)(options.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ token: options.token, action: options.action }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
