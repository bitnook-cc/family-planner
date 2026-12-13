import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { personStyle } from "../../components/people";
import { useGoogleCalendar } from "./GoogleCalendarContext";
import { calendarOwnership, suggestedFamilyCalendar, writableCalendars } from "./calendarChoices";

const CREATE = "__create__";

/**
 * Setup step: one tap-to-choose list. Creating a fresh shared calendar is
 * recommended unless one of the adult's calendars already looks like it.
 */
export function FamilyCalendarPicker({ onSaving }: { onSaving: () => void }) {
  const { connection, createCalendar, selectDefault } = useGoogleCalendar();
  const calendars = writableCalendars(connection);
  const suggested = suggestedFamilyCalendar(calendars);
  const [choice, setChoice] = useState(suggested?.id ?? CREATE);
  const [name, setName] = useState("Family");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose() {
    setSaving(true);
    setError(null);
    // Tell setup first: the family calendar exists as soon as this resolves.
    onSaving();
    try {
      if (choice === CREATE) await createCalendar(name.trim() || "Family");
      else await selectDefault(choice);
    } catch {
      setError(choice === CREATE
        ? "The new calendar couldn’t be created in Google. Please try again."
        : "That calendar couldn’t be chosen. Please try again.");
      setSaving(false);
    }
  }

  return (
    <form
      className="calendar-choice"
      onSubmit={(event) => {
        event.preventDefault();
        void choose();
      }}
    >
      <fieldset className="choice-list" disabled={saving}>
        <legend className="visually-hidden">Family calendar</legend>
        <label className={`choice-card${choice === CREATE ? " selected" : ""}`}>
          <input checked={choice === CREATE} name="family-calendar" onChange={() => setChoice(CREATE)} type="radio" value={CREATE} />
          <span className="choice-icon" aria-hidden="true"><Plus size={18} /></span>
          <span className="choice-text">
            <strong>Create a new calendar{suggested ? null : <span className="badge accent">Recommended</span>}</strong>
            <small>A fresh calendar just for the family. Share it with everyone in Google afterwards.</small>
          </span>
          <Check className="choice-check" size={18} aria-hidden="true" />
        </label>
        {choice === CREATE ? (
          <label className="choice-name" htmlFor="family-calendar-name">
            <span>Name</span>
            <input
              id="family-calendar-name"
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
              value={name}
            />
          </label>
        ) : null}
        {calendars.map((calendar) => (
          <label className={`choice-card${choice === calendar.id ? " selected" : ""}`} key={calendar.id}>
            <input
              checked={choice === calendar.id}
              name="family-calendar"
              onChange={() => setChoice(calendar.id)}
              type="radio"
              value={calendar.id}
            />
            <span className="choice-dot" aria-hidden="true" style={personStyle(calendar.backgroundColor)} />
            <span className="choice-text">
              <strong>{calendar.summary}{calendar.id === suggested?.id ? <span className="badge accent">Recommended</span> : null}</strong>
              <small>{calendarOwnership(calendar)}</small>
            </span>
            <Check className="choice-check" size={18} aria-hidden="true" />
          </label>
        ))}
      </fieldset>
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
      <button className="btn btn-lg" disabled={saving || (choice === CREATE && !name.trim())} type="submit">
        {saving ? (choice === CREATE ? "Creating…" : "Saving…") : "Continue"}
      </button>
    </form>
  );
}
