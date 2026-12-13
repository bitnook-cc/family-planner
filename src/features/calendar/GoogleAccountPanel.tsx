import { useState } from "react";
import { CircleAlert, CircleCheck, ExternalLink, RotateCw, Unplug } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";
import { suppressCalendarAutoConnect } from "./calendarChoices";

/** Settings: which Google account Homebase uses, reconnecting and disconnecting. */
export function GoogleAccountPanel() {
  const { connection, state, error: providerError, connect, disconnect, refresh } = useGoogleCalendar();
  const { status: authStatus } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const unconfigured = authStatus === "unconfigured";
  const loading = !unconfigured && (state === "idle" || state === "loading");
  const connected = !loading && Boolean(connection?.connected);
  const problem = providerError ?? connection?.connectionError ?? (state === "error" ? "Google Calendar couldn’t be checked." : null);
  const otherAdult = connected && connection?.canManageCalendars === false;
  const tone = unconfigured || loading ? "neutral" : problem ? "error" : connected ? "connected" : "disconnected";

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  const reconnect = () => void run(connect, "Google couldn’t be opened. Please try again.");

  let title = "Checking Google…";
  let detail: string | null = null;
  if (unconfigured) {
    title = "Supabase is not configured";
    detail = "Add the browser-safe Supabase values to connect Google.";
  } else if (!loading && problem) {
    title = "Google Calendar needs attention";
    detail = problem;
  } else if (otherAdult) {
    title = "Connected through another adult";
    detail = "Connect your own Google account to add your calendars or change the family calendar.";
  } else if (connected) {
    title = connection?.email ? `Connected as ${connection.email}` : "Connected";
    detail = "Homebase reads and updates the calendars it shows.";
  } else if (!loading) {
    title = "Not connected";
    detail = "Connect Google to use the family calendar.";
  }

  return (
    <div className="google-account">
      <div className={`connection-status ${tone}`} role={tone === "error" ? "alert" : undefined}>
        <span className="connection-status-icon">
          {tone === "connected" ? <CircleCheck size={20} aria-hidden="true" />
            : tone === "error" ? <CircleAlert size={20} aria-hidden="true" />
            : <Unplug size={20} aria-hidden="true" />}
        </span>
        <div className="connection-status-text">
          <strong>{title}</strong>
          {detail ? <span>{detail}</span> : null}
        </div>
      </div>

      {error ? <p className="settings-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{error}</p> : null}

      {confirming ? (
        <div className="removal-confirmation" role="alert">
          <strong>Disconnect Google from Homebase?</strong>
          <span>
            Homebase stops using your Google account, and calendars you added disappear from Homebase.
            Nothing is deleted in Google. Other adults’ connections keep working. If the family calendar came
            from your account, Homebase will ask for one again.
          </span>
          <div className="settings-actions">
            <button
              className="btn btn-danger confirming"
              disabled={busy}
              onClick={() => void run(async () => {
                suppressCalendarAutoConnect();
                await disconnect();
                setConfirming(false);
              }, "Google couldn’t be disconnected. Please try again.")}
              type="button"
            >
              {busy ? "Disconnecting…" : "Disconnect"}
            </button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirming(false)} type="button">Cancel</button>
          </div>
        </div>
      ) : !unconfigured && !loading ? (
        <div className="settings-actions">
          {problem || !connected || otherAdult ? (
            <button className="btn" disabled={busy} onClick={reconnect} type="button">
              {connected && !otherAdult ? "Reconnect Google" : "Connect Google"}
              <ExternalLink size={16} aria-hidden="true" />
            </button>
          ) : null}
          {state === "error" ? (
            <button className="btn btn-secondary" disabled={busy} onClick={() => void run(refresh, "Google Calendar couldn’t be checked.")} type="button">
              <RotateCw size={16} aria-hidden="true" />Check again
            </button>
          ) : null}
          {connected && !problem && !otherAdult ? (
            <button className="btn btn-ghost" disabled={busy} onClick={reconnect} type="button">Reconnect</button>
          ) : null}
          {connected && !otherAdult ? (
            <>
              <span className="spacer" />
              <button className="btn btn-ghost danger-text" disabled={busy} onClick={() => setConfirming(true)} type="button">
                Disconnect Google
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
