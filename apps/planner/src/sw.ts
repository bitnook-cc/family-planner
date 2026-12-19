/// <reference lib="webworker" />

import { clientsClaim } from "workbox-core";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import type { PrecacheEntry } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import {
  actionFailureNotification,
  isNotificationAction,
  notificationFromPayload,
  notificationUrl,
  pushActionEndpoint,
  sendNotificationAction,
} from "./pwa/notificationActions";
import type {
  HomebaseNotificationData,
  HomebasePushPayload,
} from "./pwa/notificationActions";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));
self.skipWaiting();
clientsClaim();

self.addEventListener("push", (event) => {
  let payload: HomebasePushPayload;
  try {
    payload = event.data?.json() as HomebasePushPayload ?? {};
  } catch {
    payload = { body: event.data?.text() };
  }

  const { title, options } = notificationFromPayload(payload, self.location.origin);
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification.data ?? { url: "/tasks" }) as HomebaseNotificationData;

  // "Done" / "Snooze 10 min": act in the background without opening the app.
  // Closing the notification is the confirmation; failures show a fallback.
  if (isNotificationAction(event.action) && data.actionToken) {
    const action = event.action;
    const token = data.actionToken;
    event.waitUntil((async () => {
      const succeeded = await sendNotificationAction({
        endpoint: pushActionEndpoint(import.meta.env.VITE_SUPABASE_URL),
        apiKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        token,
        action,
      });
      if (succeeded) return;
      const failure = actionFailureNotification(data, event.notification.tag);
      await self.registration.showNotification(failure.title, failure.options);
    })());
    return;
  }

  const target = new URL(notificationUrl(data.url, self.location.origin), self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === target.origin);
    if (existing) {
      await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
