import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import { BellRing, CircleCheckBig, Pencil, Plus, Repeat2, Search, X } from "lucide-react";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import { useHousehold } from "../household/HouseholdContext";
import { usePlannerProfiles } from "../household/profilePresentation";
import type { ResponsibilitySubtask, ResponsibilityTask } from "../../integrations/responsibilities";
import { taskMatches } from "../dashboard/planning";
import type { TaskFilter } from "../dashboard/planning";
import { PageHeader } from "../../components/PageHeader";
import { CompletionCheck } from "../../components/CompletionCheck";
import { Avatar, AvatarStack, personStyle, usePersonColour } from "../../components/people";
import { useLinger } from "../../lib/useLinger";
import { useNow, zonedParts } from "../../lib/time";
import { TaskEditor } from "./TaskEditor";
import { bucketLabels, compareTasks, describeTaskTiming, taskBucket } from "./taskFormat";
import type { TaskBucket } from "./taskFormat";

/** Bell for alerted tasks and a turn-taking marker next to the timing. */
function TaskFlags({ task }: { task: ResponsibilityTask }) {
  return (
    <>
      {task.alert ? (
        <span className="task-flag" data-alert="" title="Alerts on the wall and phones">
          <BellRing size={14} aria-hidden="true" /><span className="visually-hidden">Alert</span>
        </span>
      ) : null}
      {task.rotateAssignees ? (
        <span className="task-flag" data-rotates="" title="Takes turns">
          <Repeat2 size={14} aria-hidden="true" /><span className="visually-hidden">Takes turns</span>
        </span>
      ) : null}
    </>
  );
}

const statusFilters: Array<{ value: TaskFilter; label: string }> = [
  { value: "open", label: "Open" },
  { value: "today", label: "Today" },
  { value: "overdue", label: "Overdue" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Done" },
  { value: "all", label: "All" },
];

function taskContainsId(task: ResponsibilityTask, taskId: string | null) {
  return task.id === taskId || task.subtasks.some((subtask) => subtask.id === taskId);
}

export function TaskRow({
  task,
  today,
  onToggle,
  onEdit,
  highlight = false,
}: {
  task: ResponsibilityTask;
  today: string;
  onToggle: () => void;
  onEdit?: () => void;
  highlight?: boolean;
}) {
  const colour = usePersonColour(task.profileIds);
  const overdue = !task.completed && task.recurrence === "none" && task.dueDate !== null && task.dueDate < today;
  const meta = (
    <span className="row-meta">
      {overdue ? <span className="badge danger">Overdue</span> : null}
      <TaskFlags task={task} />
      <span>{describeTaskTiming(task, today)}</span>
      {task.notes ? <span className="subtle">· {task.notes}</span> : null}
    </span>
  );
  return (
    <div className={`row${task.completed ? " done" : ""}${highlight ? " highlight" : ""}`} id={`task-${task.id}`}>
      <CompletionCheck colour={colour} completed={task.completed} label={task.title} onToggle={onToggle} />
      {onEdit ? (
        <button aria-label={`Edit ${task.title}`} className="row-main" onClick={onEdit} type="button">
          <span className="row-title">{task.title}</span>
          {meta}
        </button>
      ) : (
        <div className="row-main"><span className="row-title">{task.title}</span>{meta}</div>
      )}
      <AvatarStack ids={task.profileIds} />
    </div>
  );
}

export function SubtaskRow({
  item,
  onToggle,
  highlight = false,
}: {
  item: ResponsibilitySubtask;
  onToggle: () => void;
  highlight?: boolean;
}) {
  const colour = usePersonColour(item.effectiveProfileIds);
  return (
    <div className={`row subtask-row${item.completed ? " done" : ""}${highlight ? " highlight" : ""}`} id={`task-${item.id}`}>
      <CompletionCheck colour={colour} completed={item.completed} label={item.title} onToggle={onToggle} />
      <div className="row-main"><span className="row-title">{item.title}</span></div>
      <AvatarStack ids={item.effectiveProfileIds} />
    </div>
  );
}

export function RoutineCard({
  task,
  today,
  onToggle,
  onEdit,
  focusedId,
  limit,
}: {
  task: ResponsibilityTask;
  today: string;
  onToggle: (id: string) => void;
  onEdit?: () => void;
  focusedId?: string | null;
  limit?: number;
}) {
  const completed = task.subtasks.filter((subtask) => subtask.completed).length;
  const colour = usePersonColour(task.profileIds);
  const visible = limit ? task.subtasks.filter((subtask) => !subtask.completed).slice(0, limit) : task.subtasks;
  return (
    <section
      aria-labelledby={`routine-${task.id}`}
      className={`routine${task.completed ? " done" : ""}${task.id === focusedId ? " highlight" : ""}`}
      id={`task-${task.id}`}
      style={personStyle(colour)}
    >
      <div className="routine-head">
        <div className="routine-ring" aria-hidden="true" style={{ "--pct": `${task.subtasks.length ? (completed / task.subtasks.length) * 100 : 0}%` } as CSSProperties}>
          <span>{completed}/{task.subtasks.length}</span>
        </div>
        <div className="routine-copy">
          <h3 id={`routine-${task.id}`}>{task.title}</h3>
          <span className="row-meta"><TaskFlags task={task} /><span>{describeTaskTiming(task, today)}</span></span>
        </div>
        <AvatarStack ids={task.profileIds} />
        {onEdit ? (
          <button aria-label={`Edit ${task.title}`} className="icon-btn" onClick={onEdit} type="button"><Pencil size={18} aria-hidden="true" /></button>
        ) : null}
      </div>
      <div className="progress" aria-label={`${completed} of ${task.subtasks.length} subtasks complete`} role="img">
        <span style={{ width: `${task.subtasks.length ? (completed / task.subtasks.length) * 100 : 0}%` }} />
      </div>
      <div className="list">
        {visible.map((subtask) => (
          <SubtaskRow highlight={subtask.id === focusedId} item={subtask} key={subtask.id} onToggle={() => onToggle(subtask.id)} />
        ))}
        {limit && task.subtasks.length - completed > visible.length ? (
          <p className="more-note">+{task.subtasks.length - completed - visible.length} more steps</p>
        ) : null}
      </div>
    </section>
  );
}

export function TasksPage() {
  const { state, tasks, error, toggleTask } = useResponsibilities();
  const location = useLocation();
  const { household } = useHousehold();
  const { members } = usePlannerProfiles();
  const clock = zonedParts(useNow(), household?.timezone ?? "Australia/Sydney");
  const params = new URLSearchParams(location.search);
  const requestedFilter = params.get("filter");
  const [filter, setFilter] = useState<TaskFilter>(statusFilters.some((option) => option.value === requestedFilter) ? requestedFilter as TaskFilter : "open");
  const [profileFilter, setProfileFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [editorTask, setEditorTask] = useState<ResponsibilityTask | null | undefined>();
  const { hold, isHeld } = useLinger();
  const focusedTaskId = params.get("task");
  const hasFocusedTask = Boolean(focusedTaskId && tasks.some((task) => taskContainsId(task, focusedTaskId)));
  const filtersActive = filter !== "open" || profileFilter !== "all" || query.trim() !== "";

  const toggle = (id: string) => {
    hold(id);
    const parent = tasks.find((task) => task.subtasks.some((subtask) => subtask.id === id));
    if (parent) hold(parent.id);
    void toggleTask(id);
  };

  const filtered = useMemo(() => tasks
    .filter((task) => taskContainsId(task, focusedTaskId)
      || isHeld(task.id)
      || taskMatches(task, filter, profileFilter, query, clock.date, clock.time))
    .sort(compareTasks), [clock.date, clock.time, filter, focusedTaskId, isHeld, profileFilter, query, tasks]);

  const groups = useMemo(() => {
    if (filter !== "open") return [{ bucket: null as TaskBucket | null, tasks: filtered }];
    const order: TaskBucket[] = ["overdue", "today", "upcoming", "someday", "done"];
    const byBucket = new Map<TaskBucket, ResponsibilityTask[]>();
    for (const task of filtered) {
      // Recently completed tasks stay in their original group until they settle.
      const bucket = task.completed && isHeld(task.id)
        ? taskBucket({ ...task, completed: false }, clock.date, clock.time)
        : taskBucket(task, clock.date, clock.time);
      byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), task]);
    }
    return order.filter((bucket) => byBucket.has(bucket)).map((bucket) => ({ bucket, tasks: byBucket.get(bucket)! }));
  }, [clock.date, clock.time, filter, filtered, isHeld]);

  const openToday = tasks.filter((task) => task.scheduledToday && !task.completed).length;

  useEffect(() => {
    if (!focusedTaskId || !hasFocusedTask) return;
    document.getElementById(`task-${focusedTaskId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusedTaskId, hasFocusedTask]);

  const clearFilters = () => {
    setFilter("open");
    setProfileFilter("all");
    setQuery("");
    setSearchOpen(false);
  };

  return (
    <div className="page tasks-page">
      <PageHeader
        title="Tasks"
        subtitle={openToday ? `${openToday} to do today` : "All clear for today"}
        actions={(
          <button className="btn" onClick={() => setEditorTask(null)} type="button"><Plus size={18} aria-hidden="true" />Add task</button>
        )}
      />

      <div className="filter-bar" role="search" aria-label="Filter tasks">
        <div aria-label="Status" className="chip-row" role="group">
          {statusFilters.map((option) => (
            <button aria-pressed={filter === option.value} className="chip" key={option.value} onClick={() => setFilter(option.value)} type="button">
              {option.label}
            </button>
          ))}
        </div>
        <div aria-label="Assigned to" className="chip-row people-filter" role="group">
          {members.map((profile) => (
            <button
              aria-label={`Only ${profile.name}`}
              aria-pressed={profileFilter === profile.id}
              className="chip person"
              key={profile.id}
              onClick={() => setProfileFilter((current) => current === profile.id ? "all" : profile.id)}
              style={personStyle(profile.colour)}
              title={profile.name}
              type="button"
            >
              <Avatar profile={profile} />
              <span className="chip-name">{profile.name}</span>
            </button>
          ))}
        </div>
        {searchOpen || query ? (
          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <span className="visually-hidden">Search tasks</span>
            <input autoFocus placeholder="Search tasks" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        ) : (
          <button aria-label="Search tasks" className="icon-btn filled" onClick={() => setSearchOpen(true)} type="button"><Search size={19} aria-hidden="true" /></button>
        )}
        {filtersActive ? (
          <button className="btn btn-ghost clear-filters" onClick={clearFilters} type="button"><X size={16} aria-hidden="true" />Clear filters</button>
        ) : null}
      </div>

      {error ? <p className="responsibilities-status" role="status">{error}</p> : null}
      {filter === "upcoming" ? <p className="field-hint">Repeating tasks show today’s progress. Each new day starts fresh.</p> : null}

      {state === "loading" ? <div className="card"><p className="empty">Loading tasks…</p></div> : null}
      {state !== "loading" && tasks.length === 0 ? (
        <div className="card empty">
          <CircleCheckBig size={32} aria-hidden="true" />
          <strong>No tasks yet</strong>
          <span>Add chores, errands or a morning routine for the family.</span>
        </div>
      ) : null}
      {state !== "loading" && tasks.length > 0 && !filtered.length ? (
        <div className="card empty" role="status">
          <strong>{filter === "open" && !filtersActive ? "Everything’s done" : "Nothing here"}</strong>
          <span>{filtersActive ? "No tasks match these filters. Try clearing them." : "Enjoy the quiet."}</span>
        </div>
      ) : null}

      <div className="task-groups">
        {groups.map(({ bucket, tasks: groupTasks }) => {
          const single = groupTasks.filter((task) => !task.subtasks.length);
          const routines = groupTasks.filter((task) => task.subtasks.length);
          return (
            <section aria-label={bucket ? bucketLabels[bucket] : "Tasks"} className={`task-group${bucket ? ` bucket-${bucket}` : ""}`} key={bucket ?? "all"}>
              {bucket ? <h2 className="group-label">{bucketLabels[bucket]} <span aria-hidden="true">{groupTasks.length}</span></h2> : null}
              {single.length ? (
                <div className="card list task-list">
                  {single.map((task) => (
                    <TaskRow
                      highlight={task.id === focusedTaskId}
                      key={task.id}
                      onEdit={() => setEditorTask(task)}
                      onToggle={() => toggle(task.id)}
                      task={task}
                      today={clock.date}
                    />
                  ))}
                </div>
              ) : null}
              {routines.map((task) => (
                <RoutineCard
                  focusedId={focusedTaskId}
                  key={task.id}
                  onEdit={() => setEditorTask(task)}
                  onToggle={toggle}
                  task={task}
                  today={clock.date}
                />
              ))}
            </section>
          );
        })}
      </div>
      {editorTask !== undefined ? <TaskEditor task={editorTask ?? undefined} onClose={() => setEditorTask(undefined)} /> : null}
    </div>
  );
}
