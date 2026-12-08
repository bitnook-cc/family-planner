import { useState } from "react";
import type { FormEvent } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2, X } from "lucide-react";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useHousehold } from "../household/HouseholdContext";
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
    profileIds: task.profileIds,
    subtasks: task.subtasks.map((subtask) => ({
      title: subtask.title,
      assignmentMode: subtask.assignmentMode,
      profileIds: subtask.profileIds,
    })),
  };
}

export function TaskEditor({ task, onClose }: { task?: ResponsibilityTask; onClose: () => void }) {
  const { household } = useHousehold();
  const { createTask, updateTask, deleteTask } = useResponsibilities();
  const toast = useToast();
  const today = zonedParts(new Date(), household?.timezone ?? "Australia/Sydney").date;
  const [operationId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(task?.notes));
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [dueTime, setDueTime] = useState(task?.dueTime ?? "");
  const [recurrence, setRecurrence] = useState<TaskInput["recurrence"]>(task?.recurrence ?? "none");
  const [profileIds, setProfileIds] = useState(task?.profileIds ?? []);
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
      profileIds,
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
                  const next = event.target.value as TaskInput["recurrence"];
                  setRecurrence(next);
                  if (next !== "none" && !dueDate) setDueDate(today);
                }}>
                  <option value="none">Never</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="weekly">Every week</option>
                </select></label>
              </div>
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
            <button className="btn" disabled={saving || !title.trim() || invalidSubtask} type="submit">{saving ? "Saving…" : "Save task"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
