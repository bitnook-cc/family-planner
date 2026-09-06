import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BellRing, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import type { HouseholdReminder, ReminderInput } from "../../integrations/reminders";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { recurrenceLabel } from "../responsibilities/recurrence";
import { useReminders } from "./ReminderContext";
import { reminderIsDue, reminderTiming, zonedDateTime } from "./reminderSchedule";
import { useDialog } from "../../lib/useDialog";

function ReminderProfileChoices({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (profileIds: string[]) => void;
}) {
  const { profiles } = useHousehold();
  return (
    <fieldset className="responsibility-profile-options">
      <legend>For profiles</legend>
      <p>Leave everyone unselected for a household reminder.</p>
      <div>
        {profiles.map((profile) => (
          <label
            key={profile.id}
            style={{ borderColor: selected.includes(profile.id) ? profile.colour : undefined }}
          >
            <input
              checked={selected.includes(profile.id)}
              onChange={(event) => onChange(event.target.checked
                ? [...selected, profile.id]
                : selected.filter((profileId) => profileId !== profile.id))}
              type="checkbox"
            />
            <span style={{ backgroundColor: profile.colour }} />
            {profile.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ReminderEditor({
  reminder,
  onClose,
}: {
  reminder?: HouseholdReminder;
  onClose: () => void;
}) {
  const { household } = useHousehold();
  const { createReminder, updateReminder } = useReminders();
  const [operationId] = useState(() => crypto.randomUUID());
  const today = zonedDateTime(new Date(), household?.timezone ?? "Australia/Sydney").date;
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [notes, setNotes] = useState(reminder?.notes ?? "");
  const [startsOn, setStartsOn] = useState(reminder?.startsOn ?? today);
  const [reminderTime, setReminderTime] = useState(reminder?.reminderTime ?? "08:00");
  const [recurrence, setRecurrence] = useState<ReminderInput["recurrence"]>(
    reminder?.recurrence ?? "none",
  );
  const [profileIds, setProfileIds] = useState(reminder?.profileIds ?? []);
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || !startsOn || !reminderTime) return;
    setSaving(true);
    setError(null);
    const input: ReminderInput = {
      operationId,
      title: title.trim(),
      notes: notes.trim() || undefined,
      startsOn,
      reminderTime,
      recurrence,
      profileIds,
    };
    try {
      if (reminder) await updateReminder(reminder.id, input);
      else await createReminder(input);
      onClose();
    } catch {
      setError("The reminder could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section
        aria-label={reminder ? "Edit reminder" : "Create reminder"}
        aria-modal="true"
        ref={dialogRef}
        className="event-dialog responsibility-editor"
        role="dialog"
      >
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Audible household alert</p><h3>{reminder ? "Edit reminder" : "Add reminder"}</h3></div>
          <button aria-label="Close reminder editor" disabled={saving} onClick={onClose} type="button"><X size={19} /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <label><span>Title</span><input maxLength={160} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label><span>Notes (optional)</span><textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <div className="responsibility-form-grid">
            <label><span>Starts</span><input required type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
            <label><span>Time</span><input required type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
            <label><span>Repeats</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value as ReminderInput["recurrence"])}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option></select></label>
          </div>
          <ReminderProfileChoices selected={profileIds} onChange={setProfileIds} />
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <div className="event-dialog-actions"><button className="secondary-button" disabled={saving} onClick={onClose} type="button">Cancel</button><button disabled={saving || !title.trim()} type="submit">{saving ? "Saving…" : "Save reminder"}</button></div>
        </form>
      </section>
    </ModalBackdrop>
  );
}

export function RemindersPage() {
  const { household } = useHousehold();
  const { state, reminders, error, acknowledgeReminder, deleteReminder } = useReminders();
  const { byId } = usePlannerProfiles();
  const [editor, setEditor] = useState<HouseholdReminder | null | undefined>();
  const [now, setNow] = useState(() => new Date());
  const timezone = household?.timezone ?? "Australia/Sydney";

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <div className="focused-page reminders-page">
      <div className="focused-page-heading">
        <div><p className="section-eyebrow">Household alarms</p><h2>Reminders</h2></div>
        <button onClick={() => setEditor(null)} type="button"><Plus size={18} />Add reminder</button>
      </div>
      {error ? <p className="responsibilities-status" role="status">{error}</p> : null}
      {state === "loading" ? <p className="calendar-data-message">Loading reminders…</p> : null}
      {state !== "loading" && reminders.length === 0 ? (
        <section className="panel empty-state">No reminders yet. Add one for anything that needs an audible acknowledgement.</section>
      ) : null}
      <div className="reminder-list">
        {reminders.map((reminder) => {
          const due = reminderIsDue(reminder, now, timezone);
          const owners = reminder.profileIds.length
            ? reminder.profileIds.map((id) => profileOrHousehold(byId, id).name).join(", ")
            : "Household";
          return (
            <section className={`panel reminder-card${due ? " due" : ""}${reminder.acknowledged ? " acknowledged" : ""}`} key={reminder.id}>
              <span className="reminder-card-icon"><BellRing size={22} aria-hidden="true" /></span>
              <div className="reminder-card-copy">
                <p className="section-eyebrow">{owners} · {recurrenceLabel(reminder.recurrence)}</p>
                <h3>{reminder.title}</h3>
                <p>{reminderTiming(reminder)}{reminder.notes ? ` · ${reminder.notes}` : ""}</p>
              </div>
              <span className={`reminder-status ${due ? "due" : reminder.acknowledged ? "acknowledged" : "scheduled"}`}>
                {due ? "Due now" : reminder.acknowledged ? "Acknowledged" : "Scheduled"}
              </span>
              <div className="reminder-card-actions">
                {due ? <button onClick={() => void acknowledgeReminder(reminder.id)} type="button"><Check size={17} />Acknowledge</button> : null}
                <button aria-label={`Edit ${reminder.title}`} className="secondary-button" onClick={() => setEditor(reminder)} type="button"><Pencil size={16} /></button>
                <button aria-label={`Delete ${reminder.title}`} className="secondary-button" onClick={() => {
                  if (window.confirm(`Delete “${reminder.title}”?`)) void deleteReminder(reminder.id);
                }} type="button"><Trash2 size={16} /></button>
              </div>
            </section>
          );
        })}
      </div>
      {editor !== undefined ? <ReminderEditor reminder={editor ?? undefined} onClose={() => setEditor(undefined)} /> : null}
    </div>
  );
}
