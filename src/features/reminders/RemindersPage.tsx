import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BellRing, Check, Plus, Trash2, X } from "lucide-react";
import type { HouseholdReminder, ReminderInput } from "../../integrations/reminders";
import { AvatarStack, PeoplePicker, personStyle, usePersonColour } from "../../components/people";
import { PageHeader } from "../../components/PageHeader";
import { useToast } from "../../components/Toast";
import { addDateDays } from "../../lib/time";
import { useHousehold } from "../household/HouseholdContext";
import { TasksTabs } from "../tasks/TasksPage";
import { useReminders } from "./ReminderContext";
import { reminderIsDue, reminderTiming, zonedDateTime } from "./reminderSchedule";
import { useDialog } from "../../lib/useDialog";

function reminderInputFrom(reminder: HouseholdReminder): ReminderInput {
  return {
    title: reminder.title,
    notes: reminder.notes ?? undefined,
    startsOn: reminder.startsOn,
    reminderTime: reminder.reminderTime,
    recurrence: reminder.recurrence,
    profileIds: reminder.profileIds,
  };
}

/** "Weekdays · 8:00 am" for repeating reminders; "Today · 8:00 am" or "Fri 12 Dec · 8:00 am" for one-offs. */
function describeTiming(reminder: HouseholdReminder, today: string) {
  const timing = reminderTiming(reminder);
  if (reminder.recurrence !== "none") return timing;
  const time = timing.split(" · ").at(-1);
  const date = reminder.startsOn;
  const label = date === today
    ? "Today"
    : date === addDateDays(today, 1)
      ? "Tomorrow"
      : new Intl.DateTimeFormat("en-AU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" as const } : {}),
        timeZone: "UTC",
      }).format(new Date(`${date}T12:00:00Z`));
  return `${label} · ${time}`;
}

export function ReminderEditor({
  reminder,
  onClose,
}: {
  reminder?: HouseholdReminder;
  onClose: () => void;
}) {
  const { household } = useHousehold();
  const { createReminder, updateReminder, deleteReminder } = useReminders();
  const toast = useToast();
  const [operationId] = useState(() => crypto.randomUUID());
  const today = zonedDateTime(new Date(), household?.timezone ?? "Australia/Sydney").date;
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [notes, setNotes] = useState(reminder?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(reminder?.notes));
  const [startsOn, setStartsOn] = useState(reminder?.startsOn ?? today);
  const [reminderTime, setReminderTime] = useState(reminder?.reminderTime ?? "08:00");
  const [recurrence, setRecurrence] = useState<ReminderInput["recurrence"]>(
    reminder?.recurrence ?? "none",
  );
  const [profileIds, setProfileIds] = useState(reminder?.profileIds ?? []);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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
      setError("The reminder could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!reminder) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteReminder(reminder.id);
      onClose();
      toast({
        message: `Deleted “${reminder.title}”`,
        actionLabel: "Undo",
        onAction: () => void createReminder(reminderInputFrom(reminder)),
      });
    } catch {
      setError("The reminder could not be deleted.");
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section
        aria-label={reminder ? "Edit reminder" : "Create reminder"}
        aria-modal="true"
        ref={dialogRef}
        className="event-dialog reminder-editor"
        role="dialog"
      >
        <div className="event-dialog-heading">
          <h2>{reminder ? "Edit reminder" : "New reminder"}</h2>
          <button aria-label="Close reminder editor" disabled={saving} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <div className="dialog-body">
            <label className="field">
              <span>Title</span>
              <input
                className="title-input"
                maxLength={160}
                placeholder="What should we remember?"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="form-row">
              <label className="field"><span>{recurrence === "none" ? "Date" : "Starting"}</span><input required type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></label>
              <label className="field"><span>Time</span><input required type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
              <label className="field"><span>Repeats</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value as ReminderInput["recurrence"])}>
                <option value="none">Never</option>
                <option value="daily">Every day</option>
                <option value="weekdays">Weekdays</option>
                <option value="weekly">Every week</option>
              </select></label>
            </div>
            <PeoplePicker legend="For" selected={profileIds} onChange={setProfileIds} />
            {showNotes ? (
              <label className="field"><span>Notes</span><textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            ) : (
              <button className="link-button add-note" onClick={() => setShowNotes(true)} type="button"><Plus size={16} aria-hidden="true" />Add a note</button>
            )}
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            {reminder ? (
              <button className={`btn btn-danger${confirmDelete ? " confirming" : ""}`} disabled={saving} onBlur={() => setConfirmDelete(false)} onClick={() => void remove()} type="button">
                <Trash2 size={17} aria-hidden="true" />{confirmDelete ? "Tap again to delete" : "Delete"}
              </button>
            ) : null}
            <span className="spacer" />
            <button className="btn btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={saving || !title.trim()} type="submit">{saving ? "Saving…" : "Save reminder"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}

function ReminderRow({
  reminder,
  due,
  today,
  onEdit,
  onAcknowledge,
}: {
  reminder: HouseholdReminder;
  due: boolean;
  today: string;
  onEdit: () => void;
  onAcknowledge: () => void;
}) {
  const colour = usePersonColour(reminder.profileIds);
  const done = reminder.acknowledged;
  return (
    <div className={`row reminder-row${due ? " due" : ""}${done ? " done" : ""}`}>
      <button aria-label={`Edit ${reminder.title}`} className="row-hit" onClick={onEdit} type="button" />
      <span aria-hidden="true" className="reminder-bell" style={personStyle(colour)}>
        <BellRing size={20} />
      </span>
      <div className="row-main">
        <h3 className="row-title">{reminder.title}</h3>
        <span className="row-meta">
          <span>{describeTiming(reminder, today)}</span>
          {reminder.notes ? <span className="subtle">· {reminder.notes}</span> : null}
        </span>
      </div>
      <div className="row-trailing">
        {due ? <span className="badge reminder-due-badge">Due now</span> : null}
        {done ? <span className="badge reminder-done-badge">{reminder.recurrence === "none" ? "Done" : "Done for today"}</span> : null}
        <AvatarStack ids={reminder.profileIds} />
        {due ? (
          <button aria-label={`Acknowledge ${reminder.title}`} className="btn reminder-ack" onClick={onAcknowledge} type="button">
            <Check size={17} aria-hidden="true" />Acknowledge
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function RemindersPage() {
  const { household } = useHousehold();
  const { state, reminders, error, acknowledgeReminder } = useReminders();
  const [editor, setEditor] = useState<HouseholdReminder | null | undefined>();
  const [now, setNow] = useState(() => new Date());
  const timezone = household?.timezone ?? "Australia/Sydney";
  const today = zonedDateTime(now, timezone).date;

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  const rank = (reminder: HouseholdReminder) =>
    reminderIsDue(reminder, now, timezone) ? 0 : reminder.acknowledged ? 2 : 1;
  const sorted = [...reminders].sort((left, right) =>
    rank(left) - rank(right) || left.reminderTime.localeCompare(right.reminderTime));

  return (
    <div className="page reminders-page">
      <PageHeader
        actions={(
          <>
            <TasksTabs />
            <button className="btn" onClick={() => setEditor(null)} type="button"><Plus size={18} aria-hidden="true" />Add reminder</button>
          </>
        )}
        title="Reminders"
      />
      {error ? <p className="notice warning" role="status">{error}</p> : null}
      {state === "loading" ? <p className="notice" role="status"><span className="spinner" aria-hidden="true" />Loading reminders…</p> : null}
      {state !== "loading" && reminders.length === 0 ? (
        <section className="card empty reminders-empty">
          <span className="reminder-bell large" aria-hidden="true"><BellRing size={26} /></span>
          <strong>No reminders yet</strong>
          <span>Reminders chime on the wall display until someone taps to acknowledge them.</span>
          <button className="btn btn-secondary" onClick={() => setEditor(null)} type="button"><Plus size={18} aria-hidden="true" />Add a reminder</button>
        </section>
      ) : null}
      {sorted.length ? (
        <section aria-label="Reminders" className="card list reminder-list">
          {sorted.map((reminder) => (
            <ReminderRow
              due={reminderIsDue(reminder, now, timezone)}
              key={reminder.id}
              onAcknowledge={() => void acknowledgeReminder(reminder.id)}
              onEdit={() => setEditor(reminder)}
              reminder={reminder}
              today={today}
            />
          ))}
        </section>
      ) : null}
      {editor !== undefined ? <ReminderEditor reminder={editor ?? undefined} onClose={() => setEditor(undefined)} /> : null}
    </div>
  );
}
