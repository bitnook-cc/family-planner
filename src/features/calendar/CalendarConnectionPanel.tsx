import { useState } from "react";
import {
  CalendarSync,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  RotateCw,
  Trash2,
} from "lucide-react";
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
    error: providerError,
    connect,
    createCalendar,
    disconnect,
    refresh,
    selectDefault,
  } = useGoogleCalendar();
  const connectionError = providerError ?? connection?.connectionError;
  const { status: authStatus } = useAuth();
  const [saving, setSaving] = useState(false);
  const [newCalendarName, setNewCalendarName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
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
              {connection.email ? `Connected as ${connection.email}` : "Using household calendar connections"}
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
              Calendar access is separate from login and is used only for Homebase features.
            </span>
          </>
        ) : null}
        {error || connectionError ? (
          <span className="calendar-connection-error">
            <CircleAlert size={15} aria-hidden="true" />
            {error ?? connectionError}
          </span>
        ) : null}
        {confirmingRemoval ? (
          <div className="calendar-removal-confirmation" role="alert">
            <strong>Disconnect your Google account?</strong>
            <span>
              This removes your stored credentials and calendars supplied by your connection.
              Other adults’ connections remain available. No Google calendars are deleted.
            </span>
            <div>
              <button
                className="secondary-button"
                disabled={saving}
                onClick={() => setConfirmingRemoval(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="danger-button"
                disabled={saving}
                onClick={() => void run(async () => {
                  await disconnect();
                  setConfirmingRemoval(false);
                }, "The calendar connection could not be removed.")}
                type="button"
              >
                {saving ? "Removing…" : "Remove from Homebase"}
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {!unconfigured && !loading ? (
        <div className="calendar-connection-actions">
          {state !== "error" && !connection?.connected ? (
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
          {state === "error" || connection?.connected ? (
            <button
              className="calendar-connect-button"
              disabled={saving}
              onClick={() => void run(connect, "Google Calendar authorization could not be started.")}
              type="button"
            >
              {connection?.connected && !canManageCalendars
                ? "Connect your Google account"
                : "Reconnect"}
              <ExternalLink size={15} aria-hidden="true" />
            </button>
          ) : null}
          {state === "error" ? (
            <button
              className="calendar-retry-button"
              disabled={saving}
              onClick={() => void run(refresh, "Calendar status could not be loaded.")}
              type="button"
            >
              Retry
              <RotateCw size={15} aria-hidden="true" />
            </button>
          ) : null}
          {state === "error" || connection?.connected ? (
            <button
              className="calendar-remove-button"
              disabled={saving}
              onClick={() => setConfirmingRemoval(true)}
              type="button"
            >
              Remove calendar
              <Trash2 size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
