import { useState } from "react";
import {
  CalendarSync,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  RotateCw,
  Trash2,
} from "lucide-react";
import type { GoogleCalendarOptionChanges } from "../../integrations/googleCalendar";
import { useAuth } from "../auth/AuthContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

function OptionSwitch({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div className="setting-row-text">
        <strong id={`${id}-label`}>{label}</strong>
        <small id={`${id}-hint`}>{hint}</small>
      </div>
      <button
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        aria-labelledby={`${id}-label`}
        className="switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      />
    </div>
  );
}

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
    setOptions,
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

  const options = connection?.options ?? { taskMirror: false, colourByPerson: false, inviteLinkedAdults: false };
  const saveOption = (changes: GoogleCalendarOptionChanges) =>
    void run(() => setOptions(changes), changes.taskMirror === undefined
      ? "The calendar option could not be saved."
      : changes.taskMirror
        ? "The Homebase calendar could not be set up. Reconnect Google and try again."
        : "Tasks could not be removed from phones.");

  const connected = !loading && Boolean(connection?.connected);
  const tone = unconfigured || loading ? "neutral" : connected ? "connected" : connectionError ? "error" : "disconnected";

  return (
    <section
      className={`calendar-connection calendar-connection-${variant}`}
      aria-label="Google Calendar connection"
    >
      <div className={`connection-status ${tone}`}>
        <span className="connection-status-icon">
          {tone === "connected" ? <CircleCheck size={20} aria-hidden="true" />
            : tone === "error" ? <CircleAlert size={20} aria-hidden="true" />
            : <CalendarSync size={20} aria-hidden="true" />}
        </span>
        <div className="connection-status-text">
          {unconfigured ? (
            <>
              <strong>Supabase is not configured</strong>
              <span>Add the browser-safe Supabase environment values to connect a calendar.</span>
            </>
          ) : null}
          {loading ? <strong>Checking connection…</strong> : null}
          {connected && connection ? (
            <>
              <strong>{connection.email ? `Connected as ${connection.email}` : "Using household calendar connections"}</strong>
              <span>
                {connection.calendars.length} {connection.calendars.length === 1 ? "calendar" : "calendars"} · {writableCalendars.length} you can edit
              </span>
            </>
          ) : null}
          {!unconfigured && !loading && !connection?.connected ? (
            <>
              <strong>{connectionError ? "Connection unavailable" : "Not connected"}</strong>
              <span>Calendar access is separate from sign-in and only used by Homebase.</span>
            </>
          ) : null}
        </div>
        {connected ? <span className="badge accent">Connected</span> : null}
      </div>

      {connected && connection && !canManageCalendars ? (
        <p className="notice">
          Another adult connected this calendar. Connect your own Google account to change the household calendar.
        </p>
      ) : null}

      {connected && connection ? (
        <div className="calendar-connection-controls">
          <label className="field" htmlFor={`${variant}-household-calendar`}>
            <span>Shared default calendar</span>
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
                Choose a calendar you can edit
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
          </label>
          {canManageCalendars ? (
            <form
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
              <label className="field" htmlFor={`${variant}-new-calendar-name`}>
                <span>Or create a new calendar</span>
              </label>
              <div className="inline-form">
                <input
                  id={`${variant}-new-calendar-name`}
                  maxLength={100}
                  placeholder="Family calendar"
                  value={newCalendarName}
                  onChange={(event) => setNewCalendarName(event.target.value)}
                />
                <button className="btn btn-secondary" disabled={saving || !newCalendarName.trim()} type="submit">
                  {saving ? "Saving…" : "Create"}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {variant === "settings" && connected && connection?.defaultCalendarId ? (
        <div className="calendar-connection-controls" role="group" aria-label="Phones and watches">
          <OptionSwitch
            id="calendar-task-mirror"
            label="Show tasks on phones"
            hint={canManageCalendars || options.taskMirror
              ? "Dated tasks appear in a “Homebase” Google calendar, with alerts."
              : "Connect your own Google account to turn this on."}
            checked={options.taskMirror}
            disabled={saving || (!canManageCalendars && !options.taskMirror)}
            onChange={(taskMirror) => saveOption({ taskMirror })}
          />
          {options.taskMirror ? (
            <p className="field-hint">
              In Google Calendar, share the Homebase calendar with each family member
              {options.mirrorCalendarUrl ? (
                <> (<a href={options.mirrorCalendarUrl} rel="noreferrer" target="_blank">open its sharing settings</a>)</>
              ) : null}
              . Their phones and watches then alert them for their tasks.
            </p>
          ) : null}
          <OptionSwitch
            id="calendar-colour-by-person"
            label="Colour events by person"
            hint="New and edited events take the first assigned person’s colour in Google."
            checked={options.colourByPerson}
            disabled={saving}
            onChange={(colourByPerson) => saveOption({ colourByPerson })}
          />
          <OptionSwitch
            id="calendar-invite-adults"
            label="Invite assigned adults"
            hint="Adds them as guests, so events show in their own Google calendar."
            checked={options.inviteLinkedAdults}
            disabled={saving}
            onChange={(inviteLinkedAdults) => saveOption({ inviteLinkedAdults })}
          />
        </div>
      ) : null}

      {error || connectionError ? (
        <p className="settings-error calendar-connection-error">
          <CircleAlert size={16} aria-hidden="true" />
          {error ?? connectionError}
        </p>
      ) : null}

      {confirmingRemoval ? (
        <div className="removal-confirmation" role="alert">
          <strong>Disconnect your Google account?</strong>
          <span>
            This removes your stored credentials and the calendars your connection supplies.
            Other adults’ connections remain. No Google calendars are deleted.
          </span>
          <div className="settings-actions">
            <button
              className="btn btn-danger confirming"
              disabled={saving}
              onClick={() => void run(async () => {
                await disconnect();
                setConfirmingRemoval(false);
              }, "The calendar connection could not be removed.")}
              type="button"
            >
              {saving ? "Removing…" : "Remove from Homebase"}
            </button>
            <button
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => setConfirmingRemoval(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {!unconfigured && !loading && !confirmingRemoval ? (
        <div className="settings-actions calendar-connection-actions">
          {state !== "error" && !connection?.connected ? (
            <button
              className={`btn${variant === "setup" ? " btn-lg" : ""}`}
              disabled={saving}
              onClick={() => void run(connect, "Google Calendar authorization could not be started.")}
              type="button"
            >
              Connect Google Calendar
              <ExternalLink size={16} aria-hidden="true" />
            </button>
          ) : null}
          {state === "error" || connection?.connected ? (
            <button
              className={`btn ${connection?.connected && canManageCalendars ? "btn-secondary" : ""}`}
              disabled={saving}
              onClick={() => void run(connect, "Google Calendar authorization could not be started.")}
              type="button"
            >
              {connection?.connected && !canManageCalendars
                ? "Connect your Google account"
                : "Reconnect"}
              <ExternalLink size={16} aria-hidden="true" />
            </button>
          ) : null}
          {state === "error" ? (
            <button
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => void run(refresh, "Calendar status could not be loaded.")}
              type="button"
            >
              <RotateCw size={16} aria-hidden="true" />
              Retry
            </button>
          ) : null}
          {state === "error" || connection?.connected ? (
            <>
              <span className="spacer" />
              <button
                className="btn btn-danger"
                disabled={saving}
                onClick={() => setConfirmingRemoval(true)}
                type="button"
              >
                <Trash2 size={16} aria-hidden="true" />
                Remove calendar
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
