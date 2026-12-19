import { useState } from "react";
import type { GoogleCalendarOptionChanges } from "../../integrations/googleCalendar";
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

/** Settings: how Homebase reaches phones and watches through Google Calendar. */
export function PhoneOptionsPanel() {
  const { connection, setOptions } = useGoogleCalendar();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = connection?.options ?? { taskMirror: false, colourByPerson: false, inviteLinkedAdults: false };
  const canManage = connection?.canManageCalendars !== false;

  function save(changes: GoogleCalendarOptionChanges) {
    setSaving(true);
    setError(null);
    void setOptions(changes)
      .catch(() => setError(changes.taskMirror === undefined
        ? "The option couldn’t be saved."
        : changes.taskMirror
          ? "The Homebase calendar couldn’t be set up. Reconnect Google and try again."
          : "Tasks couldn’t be removed from phones."))
      .finally(() => setSaving(false));
  }

  return (
    <div className="phone-options" role="group" aria-label="Phones and watches">
      <OptionSwitch
        id="calendar-task-mirror"
        label="Show tasks on phones"
        hint={canManage || options.taskMirror
          ? "Dated tasks appear in a “Homebase” Google calendar, with alerts."
          : "Connect your own Google account to turn this on."}
        checked={options.taskMirror}
        disabled={saving || (!canManage && !options.taskMirror)}
        onChange={(taskMirror) => save({ taskMirror })}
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
        onChange={(colourByPerson) => save({ colourByPerson })}
      />
      <OptionSwitch
        id="calendar-invite-adults"
        label="Invite assigned adults"
        hint="Adds them as guests, so events show in their own Google calendar."
        checked={options.inviteLinkedAdults}
        disabled={saving}
        onChange={(inviteLinkedAdults) => save({ inviteLinkedAdults })}
      />
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </div>
  );
}
