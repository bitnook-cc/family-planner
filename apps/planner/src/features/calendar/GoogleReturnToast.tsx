import { useEffect } from "react";
import { useToast } from "../../components/Toast";
import { googleReturnShown, markGoogleReturnShown, takeGoogleReturn } from "./googleReturn";

/**
 * Coming back from Google's consent screen to the app (Reconnect in Settings,
 * for example): say how it went instead of landing silently on Today.
 */
export function GoogleReturnToast() {
  const toast = useToast();
  useEffect(() => {
    const result = takeGoogleReturn();
    if (!result || googleReturnShown()) return;
    markGoogleReturnShown();
    toast({ message: result.status === "connected" ? "Google Calendar connected" : result.message });
  }, [toast]);
  return null;
}
