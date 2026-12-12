import { useEffect } from "react";
import { useDebugMount } from "../../lib/debug";
import type { ReactNode } from "react";
import {
  dispatchPushNotifications,
  pushNotificationsConfigured,
} from "../../integrations/pushNotifications";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";

const foregroundDispatchInterval = 60_000;

export function PushDispatchProvider({ children }: { children: ReactNode }) {
  useDebugMount("PushDispatchProvider");
  const { status } = useAuth();
  const { household } = useHousehold();

  useEffect(() => {
    if (status !== "signedIn" || !household || !pushNotificationsConfigured()) return;

    const dispatch = () => {
      void dispatchPushNotifications(household.id).catch(() => {
        // Delivery is retried by the next foreground tick and the server-side schedule.
      });
    };
    const dispatchWhenVisible = () => {
      if (document.visibilityState === "visible") dispatch();
    };

    dispatch();
    const interval = window.setInterval(dispatch, foregroundDispatchInterval);
    window.addEventListener("focus", dispatch);
    window.addEventListener("online", dispatch);
    document.addEventListener("visibilitychange", dispatchWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", dispatch);
      window.removeEventListener("online", dispatch);
      document.removeEventListener("visibilitychange", dispatchWhenVisible);
    };
  }, [household, status]);

  return children;
}
