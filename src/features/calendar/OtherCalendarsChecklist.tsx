import { useState } from "react";
import { personStyle } from "../../components/people";
import type { ConnectedCalendar } from "../../integrations/googleCalendar";
import { PeopleChips } from "./CalendarPeople";
import { calendarOwnership, useSaveCalendarSources } from "./calendarChoices";

/**
 * Tick the calendars Homebase should also show and say whose each one is.
 * Used as the last setup step and for "Add a calendar" in Settings.
 */
export function OtherCalendarsChecklist({
  calendars,
  submitLabel,
  allowNone = false,
  onDone,
  onCancel,
}: {
  calendars: ConnectedCalendar[];
  submitLabel: string;
  /** Submitting with nothing ticked just finishes (the setup step). */
  allowNone?: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const { save, saving, error } = useSaveCalendarSources();
  const pickedIds = Object.keys(picked);

  async function submit() {
    const saved = await save(pickedIds.map((calendarId) => ({ calendarId, selected: true, profileIds: picked[calendarId] })));
    if (saved) onDone();
  }

  return (
    <form
      className="calendar-checklist"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset className="choice-list" disabled={saving}>
        <legend className="visually-hidden">Other calendars</legend>
        {calendars.map((calendar) => {
          const checked = calendar.id in picked;
          return (
            <div className={`choice-item${checked ? " selected" : ""}`} key={calendar.id}>
              <label className="choice-card">
                <input
                  checked={checked}
                  onChange={(event) => setPicked((current) => {
                    const next = { ...current };
                    if (event.target.checked) next[calendar.id] = [];
                    else delete next[calendar.id];
                    return next;
                  })}
                  type="checkbox"
                />
                <span className="choice-dot" aria-hidden="true" style={personStyle(calendar.backgroundColor)} />
                <span className="choice-text">
                  <strong>{calendar.summary}</strong>
                  <small>{calendarOwnership(calendar)}</small>
                </span>
                <span className="choice-box" aria-hidden="true" />
              </label>
              {checked ? (
                <div className="choice-people">
                  <span>Whose calendar is it?</span>
                  <PeopleChips
                    label={`Whose calendar is ${calendar.summary}?`}
                    onChange={(profileIds) => setPicked((current) => ({ ...current, [calendar.id]: profileIds }))}
                    selected={picked[calendar.id]}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
      <div className="settings-actions choice-actions">
        <button className="btn btn-lg" disabled={saving || (!pickedIds.length && !allowNone)} type="submit">
          {saving ? "Saving…" : submitLabel}
        </button>
        {onCancel ? <button className="btn btn-ghost" disabled={saving} onClick={onCancel} type="button">Cancel</button> : null}
      </div>
    </form>
  );
}
