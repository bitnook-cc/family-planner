import { useId, useState } from "react";
import type { FormEvent } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2, X } from "lucide-react";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useHousehold } from "../household/HouseholdContext";
import { usePlannerProfiles } from "../household/profilePresentation";
import { monthlyOptionLabels, occurrenceIndex, weekdayOf } from "../responsibilities/recurrence";
import type { MonthlyMode, Recurrence } from "../responsibilities/recurrence";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import type { ResponsibilityTask, SubtaskInput, TaskInput } from "../../integrations/responsibilities";
import { PeoplePicker } from "../../components/people";
import { useToast } from "../../components/Toast";
import { addDateDays, zonedParts } from "../../lib/time";
import { useDialog } from "../../lib/useDialog";

interface SubtaskDraft extends SubtaskInput {
  key: string;
}

export function taskInputFrom(task: ResponsibilityTask): TaskInput {
  return {
    title: task.title,
    notes: task.notes ?? undefined,
    dueDate: task.dueDate ?? undefined,
    dueTime: task.dueTime ?? undefined,
    recurrence: task.recurrence,
    recurrenceWeekdays: task.recurrenceWeekdays ?? null,
    recurrenceMonthly: task.recurrenceMonthly ?? "date",
    recurrenceIntervalDays: task.recurrenceIntervalDays ?? null,
    alert: task.alert ?? false,
    rotateAssignees: task.rotateAssignees ?? false,
    profileIds: task.assignedProfileIds ?? task.profileIds,
    subtasks: task.subtasks.map((subtask) => ({
      title: subtask.title,
      assignmentMode: subtask.assignmentMode,
      profileIds: subtask.profileIds,
    })),
  };
}

/** Week chips read Monday first; values are 0 = Sun … 6 = Sat. */
const weekdayChips = [
  { day: 1, short: "M", name: "Monday" },
  { day: 2, short: "T", name: "Tuesday" },
  { day: 3, short: "W", name: "Wednesday" },
  { day: 4, short: "T", name: "Thursday" },
  { day: 5, short: "F", name: "Friday" },
  { day: 6, short: "S", name: "Saturday" },
  { day: 0, short: "S", name: "Sunday" },
];

export function TaskEditor({ task, initialTitle, onClose }: { task?: ResponsibilityTask; initialTitle?: string; onClose: () => void }) {
  const { household } = useHousehold();
  const { createTask, updateTask, deleteTask } = useResponsibilities();
  const toast = useToast();
  const today = zonedParts(new Date(), household?.timezone ?? "Australia/Sydney").date;
  const [operationId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(task?.title ?? initialTitle ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(task?.notes));
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [dueTime, setDueTime] = useState(task?.dueTime ?? "");
  const [recurrence, setRecurrence] = useState<Recurrence>(task?.recurrence ?? "none");
  const [weekdays, setWeekdays] = useState<number[]>(task?.recurrenceWeekdays ?? []);
  const [monthly, setMonthly] = useState<MonthlyMode>(task?.recurrenceMonthly ?? "date");
  const [intervalDays, setIntervalDays] = useState(String(task?.recurrenceIntervalDays ?? 7));
  const [alert, setAlert] = useState(task?.alert ?? false);
  const [rotate, setRotate] = useState(task?.rotateAssignees ?? false);
  const [profileIds, setProfileIds] = useState(task?.assignedProfileIds ?? task?.profileIds ?? []);
  const { members, byId } = usePlannerProfiles();
  const fieldId = useId();
  const [subtasks, setSubtasks] = useState<SubtaskDraft[]>(task?.subtasks.map((subtask) => ({
    id: subtask.id,
    key: subtask.id,
    title: subtask.title,
    assignmentMode: subtask.assignmentMode,
    profileIds: subtask.profileIds,
  })) ?? []);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);
  const startDate = dueDate || today;
  const effectiveWeekdays = weekdays.length ? weekdays : [weekdayOf(startDate)];
  const monthlyLabels = monthlyOptionLabels(startDate);
  const interval = Number(intervalDays);
  const invalidInterval = recurrence === "after_completion" && !(Number.isInteger(interval) && interval >= 1 && interval <= 365);
  const memberOrder = new Map(members.map((member, index) => [member.id, index]));
  const orderedProfileIds = [...profileIds].sort((left, right) =>
    (memberOrder.get(left) ?? Infinity) - (memberOrder.get(right) ?? Infinity));
  const canRotate = recurrence !== "none" && orderedProfileIds.length >= 2;
  const rotation = canRotate && rotate ? (() => {
    const index = occurrenceIndex({
      recurrence,
      weekdays: effectiveWeekdays,
      monthly,
      completionCount: task?.completionCount ?? 0,
    }, startDate, today);
    const name = (offset: number) => byId[orderedProfileIds[(index + offset) % orderedProfileIds.length]]?.name ?? "Someone";
    return `This time: ${name(0)} · next: ${name(1)}`;
  })() : null;
  const invalidSubtask = subtasks.some((subtask) => !subtask.title.trim() || (subtask.assignmentMode === "explicit" && subtask.profileIds.length === 0));

  const updateSubtask = (key: string, patch: Partial<SubtaskDraft>) =>
    setSubtasks((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    const input: TaskInput = {
      operationId,
      title: title.trim(),
      notes: notes.trim() || undefined,
      dueDate: dueDate || undefined,
      dueTime: dueTime || undefined,
      recurrence,
      recurrenceWeekdays: recurrence === "weekly" || recurrence === "fortnightly" ? effectiveWeekdays : null,
      recurrenceMonthly: recurrence === "monthly" ? monthly : "date",
      recurrenceIntervalDays: recurrence === "after_completion" ? interval : null,
      alert: alert && Boolean(dueTime),
      rotateAssignees: rotate && canRotate,
      profileIds: orderedProfileIds,
      subtasks: subtasks.map((subtask) => ({
        ...(subtask.id ? { id: subtask.id } : {}),
        title: subtask.title,
        assignmentMode: subtask.assignmentMode,
        profileIds: subtask.profileIds,
      })),
    };
    try {
      if (task) await updateTask(task.id, input);
      else await createTask(input);
      onClose();
    } catch {
      setError("The task could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!task) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteTask(task.id);
      onClose();
      toast({
        message: `Deleted “${task.title}”`,
        actionLabel: "Undo",
        onAction: () => void createTask(taskInputFrom(task)),
      });
    } catch {
      setError("The task could not be deleted.");
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label={task ? "Edit task" : "Create task"} aria-modal="true" className="event-dialog task-editor" role="dialog">
        <div className="event-dialog-heading">
          <h2>{task ? "Edit task" : "New task"}</h2>
          <button aria-label="Close task editor" disabled={saving} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <div className="dialog-body">
            <label className="field">
              <span>Title</span>
              <input
                className="title-input"
                maxLength={160}
                placeholder="What needs doing?"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>

            <PeoplePicker selected={profileIds} onChange={setProfileIds} />

            <fieldset className="when-field">
              <legend>When</legend>
              <div className="chip-row">
                <button aria-pressed={!dueDate} className="chip" onClick={() => setDueDate("")} type="button">No date</button>
                <button aria-pressed={dueDate === today} className="chip" onClick={() => setDueDate(today)} type="button">Today</button>
                <button aria-pressed={dueDate === addDateDays(today, 1)} className="chip" onClick={() => setDueDate(addDateDays(today, 1))} type="button">Tomorrow</button>
              </div>
              <div className="form-row">
                <label className="field"><span>{recurrence === "none" ? "Date" : "Starting"}</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
                <label className="field"><span>Time</span><input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} /></label>
                <label className="field"><span>Repeats</span><select value={recurrence} onChange={(event) => {
                  const next = event.target.value as Recurrence;
                  setRecurrence(next);
                  if (next !== "none" && !dueDate) setDueDate(today);
                }}>
                  <option value="none">Never</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="weekly">Every week</option>
                  <option value="fortnightly">Every 2 weeks</option>
                  <option value="monthly">Every month</option>
                  <option value="after_completion">After it’s done…</option>
                </select></label>
              </div>
              {recurrence === "weekly" || recurrence === "fortnightly" ? (
                <div aria-label="Repeat on" className="chip-row weekday-chips" role="group">
                  {weekdayChips.map(({ day, short, name }) => {
                    const pressed = effectiveWeekdays.includes(day);
                    return (
                      <button
                        aria-label={name}
                        aria-pressed={pressed}
                        className="chip weekday-chip"
                        key={day}
                        onClick={() => setWeekdays(pressed
                          ? effectiveWeekdays.length > 1 ? effectiveWeekdays.filter((value) => value !== day) : effectiveWeekdays
                          : [...effectiveWeekdays, day].sort((a, b) => a - b))}
                        title={name}
                        type="button"
                      >{short}</button>
                    );
                  })}
                </div>
              ) : null}
              {recurrence === "monthly" ? (
                <div aria-label="Repeat monthly" className="segmented monthly-mode" role="group">
                  <button aria-pressed={monthly === "date"} onClick={() => setMonthly("date")} type="button">{monthlyLabels.date}</button>
                  <button aria-pressed={monthly === "weekday"} onClick={() => setMonthly("weekday")} type="button">{monthlyLabels.weekday}</button>
                </div>
              ) : null}
              {recurrence === "after_completion" ? (
                <p className="after-done-field">
                  <span>every</span>
                  <input
                    aria-invalid={invalidInterval}
                    aria-label="Days after it’s done"
                    inputMode="numeric"
                    max={365}
                    min={1}
                    onChange={(event) => setIntervalDays(event.target.value)}
                    type="number"
                    value={intervalDays}
                  />
                  <span>days after it’s done</span>
                </p>
              ) : null}
              <div className="setting-row task-option">
                <div className="setting-row-text">
                  <strong id={`${fieldId}-alert`}>Alert on the wall and phones</strong>
                  <small>{dueTime ? "Chimes until someone marks it done" : "Set a time to turn on an alert"}</small>
                </div>
                <button
                  aria-checked={alert && Boolean(dueTime)}
                  aria-labelledby={`${fieldId}-alert`}
                  className="switch"
                  disabled={!dueTime}
                  onClick={() => setAlert((current) => !current)}
                  role="switch"
                  type="button"
                />
              </div>
              {canRotate ? (
                <div className="setting-row task-option">
                  <div className="setting-row-text">
                    <strong id={`${fieldId}-rotate`}>Take turns</strong>
                    <small>{rotation ?? "One person each time, in turn"}</small>
                  </div>
                  <button
                    aria-checked={rotate}
                    aria-labelledby={`${fieldId}-rotate`}
                    className="switch"
                    onClick={() => setRotate((current) => !current)}
                    role="switch"
                    type="button"
                  />
                </div>
              ) : null}
            </fieldset>

            <fieldset className="subtask-editor">
              <legend>{recurrence === "none" ? "Checklist" : "Routine steps"}</legend>
              {subtasks.length ? (
                <div className="subtask-editor-list">
                  {subtasks.map((subtask, index) => (
                    <div className="subtask-editor-row" key={subtask.key}>
                      <div className="subtask-editor-main">
                        <input
                          aria-label={`Subtask ${index + 1}`}
                          maxLength={160}
                          placeholder={`Step ${index + 1}`}
                          required
                          value={subtask.title}
                          onChange={(event) => updateSubtask(subtask.key, { title: event.target.value })}
                        />
                        <select
                          aria-label={`Assignment for subtask ${index + 1}`}
                          value={subtask.assignmentMode}
                          onChange={(event) => updateSubtask(subtask.key, { assignmentMode: event.target.value as SubtaskInput["assignmentMode"], profileIds: [] })}
                        >
                          <option value="inherit">Same as task</option>
                          <option value="household">Household</option>
                          <option value="explicit">Choose people</option>
                        </select>
                        <div className="subtask-editor-actions">
                          <button
                            aria-label={`Move subtask ${index + 1} up`}
                            className="icon-btn"
                            disabled={index === 0}
                            onClick={() => setSubtasks((current) => {
                              const next = [...current];
                              [next[index - 1], next[index]] = [next[index], next[index - 1]];
                              return next;
                            })}
                            type="button"
                          ><ChevronUp size={18} aria-hidden="true" /></button>
                          <button
                            aria-label={`Move subtask ${index + 1} down`}
                            className="icon-btn"
                            disabled={index === subtasks.length - 1}
                            onClick={() => setSubtasks((current) => {
                              const next = [...current];
                              [next[index], next[index + 1]] = [next[index + 1], next[index]];
                              return next;
                            })}
                            type="button"
                          ><ChevronDown size={18} aria-hidden="true" /></button>
                          <button
                            aria-label={`Remove subtask ${index + 1}`}
                            className="icon-btn"
                            onClick={() => setSubtasks((current) => current.filter((item) => item.key !== subtask.key))}
                            type="button"
                          ><X size={18} aria-hidden="true" /></button>
                        </div>
                      </div>
                      {subtask.assignmentMode === "explicit" ? (
                        <PeoplePicker
                          hint={null}
                          legend={`Profiles for subtask ${index + 1}`}
                          selected={subtask.profileIds}
                          onChange={(next) => updateSubtask(subtask.key, { profileIds: next })}
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="field-hint">Add steps to make a checklist. Repeating tasks start with a fresh checklist each time.</p>
              )}
              <button
                className="btn btn-secondary add-subtask-button"
                onClick={() => setSubtasks((current) => [...current, {
                  key: crypto.randomUUID(),
                  title: "",
                  assignmentMode: "inherit",
                  profileIds: [],
                }])}
                type="button"
              ><Plus size={18} aria-hidden="true" />Add subtask</button>
            </fieldset>

            {showNotes ? (
              <label className="field"><span>Notes</span><textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            ) : (
              <button className="link-button add-note" onClick={() => setShowNotes(true)} type="button"><Plus size={16} aria-hidden="true" />Add a note</button>
            )}
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            {task ? (
              <button className={`btn btn-danger${confirmDelete ? " confirming" : ""}`} disabled={saving} onClick={() => void remove()} type="button">
                <Trash2 size={17} aria-hidden="true" />{confirmDelete ? "Tap again to delete" : "Delete"}
              </button>
            ) : null}
            <span className="spacer" />
            <button className="btn btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={saving || !title.trim() || invalidSubtask || invalidInterval} type="submit">{saving ? "Saving…" : "Save task"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
