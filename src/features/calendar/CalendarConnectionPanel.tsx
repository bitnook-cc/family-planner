import { useState } from "react";
import { CalendarSync, CircleAlert, CircleCheck, ExternalLink, RotateCw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

export function CalendarConnectionPanel({
  variant = "settings",
}: {
  variant?: "setup" | "settings";
}) {
  const {
    connection,
    state,
    error: connectionError,
    connect,
    createCalendar,
    refresh,
    selectDefault,
  } = useGoogleCalendar();
  const { status: authStatus } = useAuth();
  const [saving, setSaving] = useState(false);
  const [newCalendarName, setNewCalendarName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const writableCalendars =
    connection?.calendars.filter((calendar) =>
      ["writer", "owner"].includes(calendar.accessRole),
    ) ?? [];
  const canManageCalendars = connection?.canManageCalendars !== false;
  const selectedCalendarVisible = writableCalendars.some(
    (calendar) => calendar.id === connection?.defaultCalendarId,
  );
  const unconfigured = authStatus === "unconfigured";
  const loading = !unconfigured && (state === "idle" || state === "loading");

  async function run(action: () => Promise<void>, message: string) {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={`calendar-connection calendar-connection-${variant}`}
      aria-label="Google Calendar connection"
    >
      <span className="calendar-connection-icon">
        <CalendarSync size={22} aria-hidden="true" />
      </span>
      <div>
        <p className="section-eyebrow">Google Calendar</p>
        {unconfigured ? (
          <>
            <strong>Supabase is not configured</strong>
            <span>Add the browser-safe Supabase environment values to connect a calendar.</span>
          </>
        ) : null}
        {loading ? <strong>Checking connection…</strong> : null}
        {!loading && connection?.connected ? (
          <>
            <strong>
              <CircleCheck size={17} aria-hidden="true" />
              Connected as {connection.email}
            </strong>
            <span>
              {connection.calendars.length} visible calendars · {writableCalendars.length} writable
            </span>
            {!canManageCalendars ? (
              <span>
                This calendar is connected by another adult. Connect your own Google account to
                change the household calendar.
              </span>
            ) : null}
            <div className="calendar-connection-controls">
              <label htmlFor={`${variant}-household-calendar`}>Shared default calendar</label>
              <select
                id={`${variant}-household-calendar`}
                value={connection.defaultCalendarId ?? ""}
                disabled={saving || !canManageCalendars}
                onChange={(event) =>
                  void run(
                    () => selectDefault(event.target.value),
                    "The household calendar could not be changed.",
                  )
                }
              >
                <option value="" disabled>
                  Choose a writable calendar
                </option>
                {connection.defaultCalendarId && !selectedCalendarVisible ? (
                  <option value={connection.defaultCalendarId}>Current household calendar</option>
                ) : null}
                {writableCalendars.map((calendar) => (
                  <option key={calendar.id} value={calendar.id}>
                    {calendar.summary}{calendar.primary ? " (primary)" : ""}
                  </option>
                ))}
              </select>
              {canManageCalendars ? <form
                className="calendar-create-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const summary = newCalendarName.trim();
                  if (!summary) return;
                  void run(async () => {
                    await createCalendar(summary);
                    setNewCalendarName("");
                  }, "The new Google calendar could not be created.");
                }}
              >
                <label htmlFor={`${variant}-new-calendar-name`}>Or create a new calendar</label>
                <div>
                  <input
                    id={`${variant}-new-calendar-name`}
                    maxLength={100}
                    placeholder="Family calendar"
                    value={newCalendarName}
                    onChange={(event) => setNewCalendarName(event.target.value)}
                  />
                  <button disabled={saving || !newCalendarName.trim()} type="submit">
                    {saving ? "Saving…" : "Create"}
                  </button>
                </div>
              </form> : null}
            </div>
          </>
        ) : null}
        {!unconfigured && !loading && !connection?.connected ? (
          <>
            <strong>{connectionError ? "Connection unavailable" : "Connect your calendar"}</strong>
            <span>
              Calendar access is separate from login and is used only for planner features.
            </span>
          </>
        ) : null}
        {error || connectionError ? (
          <span className="calendar-connection-error">
            <CircleAlert size={15} aria-hidden="true" />
            {error ?? connectionError}
          </span>
        ) : null}
      </div>
      {!unconfigured && !loading && state !== "error" && !connection?.connected ? (
        <button
          className="calendar-connect-button"
          disabled={saving}
          onClick={() => void run(connect, "Google Calendar authorization could not be started.")}
          type="button"
        >
          Connect
          <ExternalLink size={15} aria-hidden="true" />
        </button>
      ) : null}
      {variant === "settings" && connection?.connected ? (
        <button
          className="calendar-connect-button"
          disabled={saving}
          onClick={() => void run(connect, "Google Calendar authorization could not be started.")}
          type="button"
        >
          {canManageCalendars ? "Reconnect" : "Connect your Google account"}
          <ExternalLink size={15} aria-hidden="true" />
        </button>
      ) : null}
      {!unconfigured && state === "error" ? (
        <button
          className="calendar-connect-button"
          disabled={saving}
          onClick={() => void run(refresh, "Calendar status could not be loaded.")}
          type="button"
        >
          Retry
          <RotateCw size={15} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  );
}
