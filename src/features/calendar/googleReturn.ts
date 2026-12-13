/**
 * Google's calendar consent screen sends families back to `/?google=connected`
 * or `/?google=error&reason=…`. This reads that result once, removes it from
 * the address bar (so a reload doesn't show it again) and turns the reason
 * into a sentence a family can act on.
 */
export type GoogleReturn =
  | { status: "connected" }
  | { status: "error"; reason: string; message: string };

const messages: Record<string, string> = {
  consent_denied: "Google Calendar wasn’t connected because access was cancelled. Try again and choose Allow.",
  missing_refresh_token:
    "Google didn’t give Homebase lasting access. Try again: if it keeps happening, remove Homebase at myaccount.google.com/permissions first.",
  invalid_state: "That Google sign-in took too long or was opened twice. Please try again.",
  invalid_callback: "Google sent back an unexpected answer. Please try again.",
  invalid_household: "Your household couldn’t be found. Reload Homebase and try again.",
  exchange_failed: "Google Calendar couldn’t be connected. Please try again in a moment.",
};

let taken: GoogleReturn | null | undefined;
let shown = false;

export function googleReturnMessage(reason: string) {
  return messages[reason] ?? "Google Calendar couldn’t be connected. Please try again.";
}

export function takeGoogleReturn(): GoogleReturn | null {
  if (taken !== undefined) return taken;
  taken = null;
  if (typeof window === "undefined") return taken;
  const url = new URL(window.location.href);
  const status = url.searchParams.get("google");
  if (status !== "connected" && status !== "error") return taken;
  const reason = url.searchParams.get("reason") ?? "unknown";
  taken = status === "connected" ? { status } : { status, reason, message: googleReturnMessage(reason) };
  url.searchParams.delete("google");
  url.searchParams.delete("reason");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return taken;
}

/** The setup screen showed the result inline: the app needn't toast it too. */
export function markGoogleReturnShown() {
  shown = true;
}

export function googleReturnShown() {
  return shown;
}

/** For tests: forget the result read earlier. */
export function resetGoogleReturn() {
  taken = undefined;
  shown = false;
}
