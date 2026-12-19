import { supabase } from "./supabase/client";

export interface PushPreferences {
  taskAssignments: boolean;
  taskDue: boolean;
  householdTasks: boolean;
  leaveTime?: boolean;
}

export interface PushRegistrationStatus {
  supported: boolean;
  configured: boolean;
  permission: NotificationPermission | "unsupported";
  registered: boolean;
  preferences: PushPreferences;
}

const defaultPreferences: PushPreferences = {
  taskAssignments: true,
  taskDue: true,
  householdTasks: false,
  leaveTime: false,
};

function configuredPublicKey() {
  return import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim() ?? "";
}

export function pushNotificationsConfigured() {
  return Boolean(configuredPublicKey());
}

export function pushNotificationsSupported() {
  return typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
}

function applicationServerKey(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const decoded = window.atob(base64);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

async function currentSubscription() {
  if (!pushNotificationsSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription() ?? null;
}

async function invokePush<T>(body: Record<string, unknown>) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("push-notifications", { body });
  if (error) throw error;
  if (!data) throw new Error("The push notification service returned no data");
  return data;
}

function subscriptionKeys(subscription: PushSubscription) {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) {
    throw new Error("The browser returned an incomplete push subscription");
  }
  return { endpoint: json.endpoint, p256dh, auth };
}

export async function getPushRegistrationStatus(): Promise<PushRegistrationStatus> {
  const supported = pushNotificationsSupported();
  const configured = Boolean(configuredPublicKey());
  if (!supported || !configured) {
    return {
      supported,
      configured,
      permission: supported ? Notification.permission : "unsupported",
      registered: false,
      preferences: defaultPreferences,
    };
  }
  if (Notification.permission !== "granted") {
    return {
      supported,
      configured,
      permission: Notification.permission,
      registered: false,
      preferences: defaultPreferences,
    };
  }
  const subscription = await currentSubscription();
  if (!subscription) {
    return {
      supported,
      configured,
      permission: Notification.permission,
      registered: false,
      preferences: defaultPreferences,
    };
  }
  const result = await invokePush<{
    registered: boolean;
    preferences: PushPreferences | null;
  }>({ action: "status", endpoint: subscription.endpoint });
  return {
    supported,
    configured,
    permission: Notification.permission,
    registered: result.registered,
    preferences: result.preferences ?? defaultPreferences,
  };
}

export async function enablePushNotifications(
  householdId: string,
  preferences: PushPreferences = defaultPreferences,
) {
  if (!pushNotificationsSupported()) throw new Error("Push notifications are unsupported");
  const publicKey = configuredPublicKey();
  if (!publicKey) throw new Error("Push notifications are not configured");

  const permission = Notification.permission === "granted"
    ? "granted"
    : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission was not granted");

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(publicKey),
  });
  await invokePush<{ registered: true }>({
    action: "register",
    householdId,
    ...subscriptionKeys(subscription),
    preferences,
    userAgent: navigator.userAgent,
  });
  return subscription;
}

export async function updatePushPreferences(
  householdId: string,
  preferences: PushPreferences,
) {
  const subscription = await currentSubscription();
  if (!subscription) throw new Error("This device is not subscribed");
  await invokePush<{ registered: true }>({
    action: "register",
    householdId,
    ...subscriptionKeys(subscription),
    preferences,
    userAgent: navigator.userAgent,
  });
}

export async function disablePushNotifications() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  let unregisterError: unknown;
  try {
    await invokePush<{ registered: false }>({
      action: "unregister",
      endpoint: subscription.endpoint,
    });
  } catch (error) {
    unregisterError = error;
  } finally {
    await subscription.unsubscribe();
  }
  if (unregisterError) throw unregisterError;
}

export async function dispatchPushNotifications(householdId: string) {
  if (!pushNotificationsConfigured()) return;
  await invokePush({ action: "dispatch", householdId });
}

/** Number of family devices with notifications on (any adult), for the setup checklist. */
export async function countHouseholdPushDevices(householdId: string) {
  if (!supabase || !pushNotificationsConfigured()) return 0;
  const { data, error } = await supabase.rpc("household_push_device_count", {
    target_household_id: householdId,
  });
  if (error) return 0;
  return typeof data === "number" ? data : 0;
}
