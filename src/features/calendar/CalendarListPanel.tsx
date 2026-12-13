import { useState } from "react";
import { ChevronDown, ExternalLink, EyeOff, Plus, Star } from "lucide-react";
import { personStyle } from "../../components/people";
import { useGoogleCalendar } from "./GoogleCalendarContext";
import { OtherCalendarsChecklist } from "./OtherCalendarsChecklist";
import type { CalendarRow } from "./calendarChoices";
import { PeopleChips, PeopleDots } from "./CalendarPeople";
import {
  addableCalendars,
  calendarOwnership,
  shownCalendars,
  useSaveCalendarSources,
  writableCalendars,
} from "./calendarChoices";

function rowDetail(row: CalendarRow) {
  if (row.isFamily) return "Family calendar · new events go here";
  if (row.ownedConnection) return calendarOwnership(row);
  return row.accessRole === "reader" ? "Added by another adult · view only" : "Added by another adult";
}

function CalendarListRow({
  row,
  open,
  canMakeFamily,
  onToggle,
}: {
  row: CalendarRow;
  open: boolean;
  canMakeFamily: boolean;
  onToggle: () => void;
}) {
  const { selectDefault } = useGoogleCalendar();
  const { save, saving, error, setError } = useSaveCalendarSources();
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const [switching, setSwitching] = useState(false);
  const busy = saving || switching;
  const panelId = `calendar-row-${row.id}`;

  async function makeFamily() {
    setSwitching(true);
    setError(null);
    try {
      await selectDefault(row.id);
      setConfirmingSwitch(false);
    } catch {
      setError("The family calendar couldn’t be changed. Please try again.");
    } finally {
      setSwitching(false);
    }
  }

  return (
    <li className={`calendar-row${open ? " open" : ""}`}>
      <button aria-controls={panelId} aria-expanded={open} className="calendar-row-head" onClick={onToggle} type="button">
        <span className="source-dot" aria-hidden="true" style={personStyle(row.backgroundColor)} />
        <span className="row-main">
          <span className="row-title">{row.summary}</span>
          <span className="row-meta">{rowDetail(row)}</span>
        </span>
        <PeopleDots profileIds={row.profileIds} />
        <ChevronDown className="calendar-row-chevron" size={18} aria-hidden="true" />
      </button>
      {open ? (
        <div className="calendar-row-body" id={panelId}>
          <fieldset className="calendar-row-people" disabled={busy}>
            <legend>Whose calendar is this?</legend>
            <PeopleChips
              label={`Whose calendar is ${row.summary}?`}
              onChange={(profileIds) => void save([{ calendarId: row.id, selected: true, profileIds }])}
              selected={row.profileIds}
            />
            <small className="field-hint">Its events show with these people, unless an event names someone itself.</small>
          </fieldset>
          {confirmingSwitch ? (
            <div className="calendar-switch-confirm" role="alert">
              <strong>Use “{row.summary}” for new events?</strong>
              <span>It becomes the family calendar. Events already in the current one stay where they are.</span>
              <div className="settings-actions">
                <button className="btn" disabled={busy} onClick={() => void makeFamily()} type="button">
                  {switching ? "Switching…" : "Use for new events"}
                </button>
                <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirmingSwitch(false)} type="button">Cancel</button>
              </div>
            </div>
          ) : !row.isFamily ? (
            <div className="settings-actions">
              {canMakeFamily ? (
                <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirmingSwitch(true)} type="button">
                  <Star size={16} aria-hidden="true" />Use for new events
                </button>
              ) : null}
              <button className="btn btn-ghost" disabled={busy} onClick={() => void save([{ calendarId: row.id, selected: false }])} type="button">
                <EyeOff size={16} aria-hidden="true" />Hide from Homebase
              </button>
            </div>
          ) : (
            <p className="field-hint">To use another calendar for new events, open it here and choose “Use for new events”.</p>
          )}
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

function CreateFamilyCalendar({ onDone }: { onDone: () => void }) {
  const { createCalendar } = useGoogleCalendar();
  const [name, setName] = useState("Family");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="calendar-create-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        setError(null);
        void createCalendar(name.trim())
          .then(onDone)
          .catch(() => setError("The new calendar couldn’t be created in Google. Please try again."))
          .finally(() => setSaving(false));
      }}
    >
      <label className="field" htmlFor="new-family-calendar">
        <span>New family calendar</span>
      </label>
      <div className="inline-form">
        <input id="new-family-calendar" maxLength={100} onChange={(event) => setName(event.target.value)} value={name} />
        <button className="btn btn-secondary" disabled={saving || !name.trim()} type="submit">
          {saving ? "Creating…" : "Create"}
        </button>
      </div>
      <small className="field-hint">Creates it in Google and uses it for new events. Your other calendars stay as they are.</small>
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </form>
  );
}

/** Settings: every calendar Homebase shows, whose it is, and where new events go. */
export function CalendarListPanel() {
  const { connection } = useGoogleCalendar();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<"pick" | "create" | null>(null);
  if (!connection?.connected) {
    return <p className="settings-message">Connect Google below to choose the family calendar.</p>;
  }
  const rows = shownCalendars(connection);
  const canManage = connection.canManageCalendars !== false;
  const writable = new Set(writableCalendars(connection).map((calendar) => calendar.id));
  const addable = addableCalendars(connection);

  return (
    <div className="calendar-list-panel">
      {connection.defaultCalendarId ? null : (
        <p className="notice">No family calendar is chosen yet.</p>
      )}
      <ul className="list calendar-list">
        {rows.map((row) => (
          <CalendarListRow
            canMakeFamily={canManage && writable.has(row.id)}
            key={row.id}
            onToggle={() => setOpenId((current) => (current === row.id ? null : row.id))}
            open={openId === row.id}
            row={row}
          />
        ))}
      </ul>
      {!canManage ? (
        <p className="field-hint">Another adult connected these calendars. To add your own, connect your Google account below.</p>
      ) : adding === "pick" ? (
        <div className="calendar-add">
          <h4>Add calendars</h4>
          <OtherCalendarsChecklist
            calendars={addable}
            onCancel={() => setAdding(null)}
            onDone={() => setAdding(null)}
            submitLabel="Show in Homebase"
          />
        </div>
      ) : adding === "create" ? (
        <div className="calendar-add">
          <CreateFamilyCalendar onDone={() => setAdding(null)} />
          <button className="btn btn-ghost" onClick={() => setAdding(null)} type="button">Cancel</button>
        </div>
      ) : (
        <div className="settings-actions">
          {addable.length ? (
            <button className="btn btn-secondary" onClick={() => setAdding("pick")} type="button">
              <Plus size={16} aria-hidden="true" />Add a calendar
            </button>
          ) : null}
          <button className="btn btn-ghost" onClick={() => setAdding("create")} type="button">
            Create a new family calendar
          </button>
        </div>
      )}
      <a className="text-link" href="https://calendar.google.com/calendar/u/0/r/settings" rel="noreferrer" target="_blank">
        Share calendars with your family in Google Calendar<ExternalLink size={14} aria-hidden="true" />
      </a>
    </div>
  );
}
