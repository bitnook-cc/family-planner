import { ModalBackdrop } from "./features/dashboard/ModalBackdrop";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  CalendarDays,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleCheckBig,
  Clock3,
  House,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Settings2,
  ShoppingBasket,
  Trash2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import type {
  PlannerEvent,
  ProfileId,
} from "./data/fixtures";
import { CalendarPage } from "./features/calendar/CalendarPage";
import { useGoogleCalendarEvents } from "./features/calendar/calendarEvents";
import { SettingsPage } from "./features/settings/SettingsPage";
import { useResponsibilities } from "./features/responsibilities/ResponsibilitiesContext";
import { useShopping } from "./features/shopping/ShoppingContext";
import { useHousehold } from "./features/household/HouseholdContext";
import { RemindersPage } from "./features/reminders/RemindersPage";
import { HeaderWeather, WeatherPanel } from "./features/weather/WeatherDisplay";
import type {
  ResponsibilityTask,
  ResponsibilitySubtask,
  SubtaskInput,
  TaskInput,
} from "./integrations/responsibilities";
import { shoppingCategories } from "./integrations/shopping";
import type { ShoppingItem, ShoppingItemInput } from "./integrations/shopping";
import {
  profileOrHousehold,
  usePlannerProfiles,
} from "./features/household/profilePresentation";
import { PictureMode } from "./features/photos/PictureMode";
import { addDateDays, useNow, zonedInstant, zonedParts } from "./lib/time";
import { dayEmphasis, taskMatches, taskOverdue } from "./features/dashboard/planning";
import type { TaskFilter } from "./features/dashboard/planning";
import { TomorrowPreview } from "./features/dashboard/TomorrowPreview";
import { WallDisplay } from "./features/display/WallDisplay";
import { TravelPanel } from "./features/travel/TravelPanel";
import { QuickCapture } from "./features/dashboard/QuickCapture";
import { EventEditor } from "./features/calendar/EventEditor";
import { ReminderEditor } from "./features/reminders/RemindersPage";
import { useCalendarReplica } from "./features/calendar/CalendarReplicaContext";
import { useDialog } from "./lib/useDialog";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const navigation: NavItem[] = [
  { to: "/", label: "Today", icon: House },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/tasks", label: "Tasks", icon: CircleCheckBig },
  { to: "/shopping", label: "Shopping", icon: ShoppingBasket },
  { to: "/reminders", label: "Reminders", icon: BellRing },
  { to: "/settings", label: "Settings", icon: Settings2 },
];

function ProfileDots({ ids }: { ids: ProfileId[] }) {
  const { byId } = usePlannerProfiles();
  if (ids.length === 0) {
    return <span className="household-label">Household</span>;
  }

  return (
    <span className="profile-dots" aria-label={ids.map((id) => profileOrHousehold(byId, id).name).join(", ")}>
      {ids.map((id) => {
        const profile = profileOrHousehold(byId, id);
        return (
        <span
          className="profile-dot"
          key={id}
          style={{ backgroundColor: profile.colour }}
          title={profile.name}
        />
        );
      })}
    </span>
  );
}

function ProfileAvatars({ ids }: { ids: ProfileId[] }) {
  const { byId } = usePlannerProfiles();
  const profileIds = ids.length ? ids : (["family"] as ProfileId[]);

  return (
    <span
      aria-label={profileIds.map((id) => profileOrHousehold(byId, id).name).join(", ")}
      className="profile-avatars"
    >
      {profileIds.map((id) => {
        const profile = profileOrHousehold(byId, id);
        return (
        <span
          aria-hidden="true"
          className="profile-avatar"
          key={id}
          style={{ backgroundColor: profile.tint, color: profile.colour }}
          title={profile.name}
        >
          {profile.initial}
        </span>
        );
      })}
    </span>
  );
}

function ProfileStrip() {
  const { members } = usePlannerProfiles();
  return (
    <div className="profile-strip" aria-label="Household profiles">
      {members.map((profile) => (
        <div className="profile-chip" key={profile.id}>
          <span
            className="profile-avatar"
            style={{ backgroundColor: profile.tint, color: profile.colour }}
          >
            {profile.initial}
          </span>
          <span>{profile.name}</span>
        </div>
      ))}
    </div>
  );
}

function AppHeader() {
  const { household } = useHousehold();
  const timeZone = household?.timezone ?? "Australia/Sydney";
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const date = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(now);
  const hour = Number(zonedParts(now, timeZone).time.slice(0, 2));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <header className="app-header">
      <div className="header-copy">
        <div className="homebase-wordmark" aria-label="Homebase">
          <img src="/homebase-mark.svg" alt="" />
          <span>homebase</span>
        </div>
        <p className="eyebrow">{date}</p>
        <h1>{greeting}</h1>
        <p className="header-summary">Here’s what the family needs today.</p>
      </div>
      <div className="header-status">
        <time className="clock" dateTime={now.toISOString()} aria-label={`Current time ${time}`}>
          {time}
        </time>
        <HeaderWeather />
      </div>
      <ProfileStrip />
    </header>
  );
}

function PrimaryNavigation() {
  return (
    <nav className="primary-navigation" aria-label="Primary navigation">
      <div className="nav-brand" aria-label="Homebase">
        <img src="/homebase-mark.svg" alt="" />
        <span>homebase</span>
      </div>
      <div className="nav-items">
        {navigation.map(({ to, label, icon: Icon }) => (
          <NavLink
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            end={to === "/"}
            key={to}
            to={to}
          >
            <Icon size={23} strokeWidth={1.9} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function SectionHeader({
  title,
  eyebrow,
  link,
}: {
  title: string;
  eyebrow?: string;
  link?: { label: string; to: string };
}) {
  return (
    <div className="section-header">
      <div>
        {eyebrow ? <p className="section-eyebrow">{eyebrow}</p> : null}
        <h2>{title}</h2>
      </div>
      {link ? (
        <NavLink className="text-link" to={link.to}>
          {link.label}
          <ChevronRight size={18} aria-hidden="true" />
        </NavLink>
      ) : null}
    </div>
  );
}

function EventRow({ event }: { event: PlannerEvent }) {
  const { byId } = usePlannerProfiles();
  const accent = profileOrHousehold(byId, event.profiles[0]);
  const multiDayProgress = (event.multiDayTotal ?? 1) > 1
    ? `${event.multiDayIndex}/${event.multiDayTotal}`
    : null;

  return (
    <article className="event-row" style={{ borderLeftColor: event.colour ?? accent.colour }}>
      <div className="event-time">
        <strong>{event.allDay ? "All day" : event.start}</strong>
        {!event.allDay ? <span>{event.end}</span> : null}
      </div>
      <div className="event-copy">
        <div className="event-title-line">
          <h3>{event.title}</h3>
          {multiDayProgress ? <span className="multi-day-count">{multiDayProgress}</span> : null}
          <ProfileAvatars ids={event.profiles} />
        </div>
        {event.location ? (
          <p>
            <MapPin size={15} aria-hidden="true" />
            {event.location}
          </p>
        ) : null}
      </div>
    </article>
  );
}

function CompletionButton({
  completed,
  disabled = false,
  label,
  onToggle,
}: {
  completed: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      aria-checked={completed}
      aria-label={`${completed ? "Mark incomplete" : "Complete"}: ${label}`}
      className={`completion-button${completed ? " checked" : ""}`}
      disabled={disabled}
      onClick={onToggle}
      role="checkbox"
      type="button"
    >
      {completed ? <Check size={18} strokeWidth={2.6} aria-hidden="true" /> : null}
    </button>
  );
}

function TaskRow({ task, onToggle }: { task: ResponsibilityTask; onToggle: () => void }) {
  return (
    <div className={`item-row${task.completed ? " completed" : ""}`}>
      <CompletionButton completed={task.completed} label={task.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{task.title}</strong>
        <span>{task.timing}</span>
      </div>
      <ProfileDots ids={task.profileIds} />
    </div>
  );
}

function SubtaskRow({ item, parentTitle, onToggle }: { item: ResponsibilitySubtask; parentTitle: string; onToggle: () => void }) {
  return (
    <div className={`item-row${item.completed ? " completed" : ""}`}>
      <CompletionButton completed={item.completed} label={item.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{item.title}</strong>
        <span>{parentTitle}</span>
      </div>
      <ProfileDots ids={item.effectiveProfileIds} />
    </div>
  );
}

function RoutinePreview({ task, onToggle }: { task: ResponsibilityTask; onToggle: (id: string) => void }) {
  const completed = task.subtasks.filter((subtask) => subtask.completed).length;
  return (
    <div className="routine-preview">
      <div className="routine-preview-heading">
        <div>
          <strong>{task.title}</strong>
          <span>{task.timing}</span>
        </div>
        <span className="routine-progress-label">{completed}/{task.subtasks.length}</span>
      </div>
      <div className="progress-track" aria-label={`${completed} of ${task.subtasks.length} subtasks complete`}>
        <span style={{ width: `${task.subtasks.length ? (completed / task.subtasks.length) * 100 : 0}%` }} />
      </div>
      <div className="compact-list">
        {task.subtasks.slice(0, 4).map((subtask) => (
          <SubtaskRow item={subtask} key={subtask.id} onToggle={() => onToggle(subtask.id)} parentTitle={task.title} />
        ))}
      </div>
    </div>
  );
}

function shoppingItemDetail(item: ShoppingItem) {
  const quantity = item.quantity === null
    ? item.unit ?? ""
    : `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 3 }).format(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`;
  return [quantity, item.note].filter(Boolean).join(" · ") || item.category;
}

function ShoppingRow({
  item,
  onToggle,
  disabled = false,
}: {
  item: ShoppingItem;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={`item-row${item.completed ? " completed" : ""}`}>
      <CompletionButton completed={item.completed} disabled={disabled} label={item.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{item.title}</strong>
        <span>{shoppingItemDetail(item)}</span>
      </div>
      <span className="category-tag">{item.category}</span>
    </div>
  );
}

function TodayPage({
  tasks,
  shopping,
  toggleTask,
  toggleShopping,
  shoppingCanWrite,
}: {
  tasks: ResponsibilityTask[];
  shopping: ShoppingItem[];
  toggleTask: (id: string) => Promise<void>;
  toggleShopping: (id: string) => Promise<void>;
  shoppingCanWrite: boolean;
}) {
  const shoppingOpen = shopping.filter((item) => !item.completed).length;
  const { household } = useHousehold();
  const clock = useNow();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const { error: taskError } = useResponsibilities();
  const date = zonedParts(clock, timezone).date;
  const todayStart = zonedInstant(date, "00:00", timezone);
  const tomorrowStart = zonedInstant(addDateDays(date, 1), "00:00", timezone);
  const { events, state: calendarState, error: calendarError } = useGoogleCalendarEvents(
    todayStart,
    tomorrowStart,
  );
  const now = clock.getTime();
  const emphasis = dayEmphasis(Number(zonedParts(clock, timezone).time.slice(0, 2)));
  const overdue = tasks.filter((task) => taskOverdue(task, date, zonedParts(clock, timezone).time)).length;
  const nextEvent =
    events
      .filter((event) => event.allDay || !event.endDateTime || new Date(event.endDateTime).getTime() > now)
      .sort((left, right) => {
        if (left.allDay !== right.allDay) return left.allDay ? 1 : -1;
        return (left.startDateTime ?? "").localeCompare(right.startDateTime ?? "");
      })[0] ?? null;

  const countdown = (() => {
    if (!nextEvent) return null;
    if ((nextEvent.multiDayTotal ?? 1) > 1) {
      return `${nextEvent.multiDayIndex}/${nextEvent.multiDayTotal}`;
    }
    if (nextEvent.allDay || !nextEvent.startDateTime) return "today";
    const minutes = Math.max(0, Math.round((new Date(nextEvent.startDateTime).getTime() - now) / 60_000));
    if (minutes < 60) return `in ${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return `in ${hours}h${remainder ? ` ${remainder}m` : ""}`;
  })();

  return (
    <div className={`dashboard-grid emphasis-${emphasis.phase}`}>
      <section className="dashboard-emphasis" aria-label="Today’s focus"><div><p className="section-eyebrow">{emphasis.phase === "daytime" ? "Afternoon" : emphasis.phase}</p><h2>{emphasis.title}</h2><p>{emphasis.detail}</p></div><NavLink to="/tasks?filter=overdue">{overdue ? `${overdue} overdue · Review tasks` : "No overdue tasks"}</NavLink></section>
      <div className="dashboard-primary">
        <section className="next-up-card" aria-labelledby="next-up-title">
          <div className="next-up-topline">
            <p className="section-eyebrow">
              <Navigation size={15} aria-hidden="true" />
              Next up
            </p>
            {countdown ? <span className="countdown">{countdown}</span> : null}
          </div>
          <div className="next-up-body">
            <div>
              <h2 id="next-up-title">
                {calendarState === "loading"
                  ? "Loading your calendar…"
                  : nextEvent?.title ?? "Nothing else scheduled"}
              </h2>
              {nextEvent ? (
                <p className="next-up-meta">
                  <Clock3 size={18} aria-hidden="true" />
                  {nextEvent.allDay ? "All day" : nextEvent.start}
                  {nextEvent.location ? ` · ${nextEvent.location}` : ""}
                </p>
              ) : null}
            </div>
          </div>
          {nextEvent ? (
            <div className="next-up-footer">
              <ProfileAvatars ids={nextEvent.profiles} />
              <span className="traffic-note">From Google Calendar</span>
            </div>
          ) : null}
        </section>

        <TravelPanel />
        <section className="panel schedule-panel">
          <SectionHeader title="Today" eyebrow="Schedule" link={{ label: "Full calendar", to: "/calendar" }} />
          <div className="event-list">
            {calendarState === "loading" ? <p className="calendar-data-message">Loading events…</p> : null}
            {calendarState === "error" ? <p className="calendar-data-message error">{calendarError}</p> : null}
            {calendarState === "offline" ? <p className="calendar-data-message">{calendarError}</p> : null}
            {calendarState !== "loading" && calendarState !== "error" && events.length === 0 ? (
              <p className="calendar-data-message">No events scheduled today.</p>
            ) : null}
            {events.map((event) => (
              <EventRow event={event} key={event.id} />
            ))}
          </div>
        </section>
        <TomorrowPreview />
      </div>

      <aside className="dashboard-secondary">
        <WeatherPanel />

        <section className="panel">
          <SectionHeader
            title="Things to do"
            eyebrow={`${tasks.filter((task) => !task.completed).length} remaining`}
            link={{ label: "All tasks", to: "/tasks" }}
          />
          <div className="task-preview-list">
            {taskError ? <p role="status" className="settings-error">{taskError}</p> : null}
            {[...tasks].filter((task) => !task.completed).sort((a, b) =>
              (a.dueDate ?? date).localeCompare(b.dueDate ?? date) ||
              (a.dueTime ?? "23:59").localeCompare(b.dueTime ?? "23:59")
            ).slice(0, 4).map((task) => task.subtasks.length ? (
              <RoutinePreview key={task.id} onToggle={(id) => void toggleTask(id)} task={task} />
            ) : (
              <TaskRow key={task.id} onToggle={() => void toggleTask(task.id)} task={task} />
            ))}
          </div>
        </section>

        <section className="shopping-summary">
          <div className="shopping-icon">
            <ShoppingBasket size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="section-eyebrow">Shopping</p>
            <h2>{shoppingOpen} items left</h2>
          </div>
          <NavLink className="round-link" to="/shopping" aria-label="Open shopping list">
            <ChevronRight size={20} aria-hidden="true" />
          </NavLink>
          <div className="shopping-preview-items">
            {shopping.slice(0, 3).map((item) => (
              <button
                className={item.completed ? "completed" : ""}
                disabled={!shoppingCanWrite}
                key={item.id}
                onClick={() => void toggleShopping(item.id)}
                type="button"
              >
                {item.title}
              </button>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}

function localDateKey(timezone: string) {
  return zonedParts(new Date(), timezone).date;
}

function ProfileAssignmentChoices({
  selected,
  onChange,
  legend = "Assign to profiles",
  hint = "Leave everyone unselected for a household responsibility.",
}: {
  selected: string[];
  onChange: (profileIds: string[]) => void;
  legend?: string;
  hint?: string;
}) {
  const { profiles } = useHousehold();
  return (
    <fieldset className="responsibility-profile-options">
      <legend>{legend}</legend>
      <p>{hint}</p>
      <div>
        {profiles.map((profile) => (
          <label key={profile.id} style={{ borderColor: selected.includes(profile.id) ? profile.colour : undefined }}>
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

interface SubtaskDraft extends SubtaskInput {
  key: string;
}

function TaskEditor({ task, onClose }: { task?: ResponsibilityTask; onClose: () => void }) {
  const { household } = useHousehold();
  const { createTask, updateTask } = useResponsibilities();
  const [operationId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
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
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);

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
      setError("The task could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label={task ? "Edit task" : "Create task"} aria-modal="true" className="event-dialog responsibility-editor" role="dialog">
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Household responsibility</p><h3>{task ? "Edit task" : "Add task"}</h3></div>
          <button aria-label="Close task editor" disabled={saving} onClick={onClose} type="button"><X size={19} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <label><span>Title</span><input maxLength={160} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label><span>Notes (optional)</span><textarea maxLength={2000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <div className="responsibility-form-grid">
            <label><span>Due or start date</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
            <label><span>Time</span><input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} /></label>
            <label><span>Repeats</span><select value={recurrence} onChange={(event) => {
              const next = event.target.value as TaskInput["recurrence"];
              setRecurrence(next);
              if (next !== "none" && !dueDate) setDueDate(localDateKey(household?.timezone ?? "Australia/Sydney"));
            }}>
              <option value="none">Does not repeat</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Every week</option>
            </select></label>
          </div>
          <ProfileAssignmentChoices selected={profileIds} onChange={setProfileIds} />
          <fieldset className="subtask-editor">
            <legend>Subtasks</legend>
            <p>Add subtasks to make this a routine or a one-off checklist. Recurring tasks start them clean each time.</p>
            <div className="subtask-editor-list">
              {subtasks.map((subtask, index) => (
                <div className="subtask-editor-row" key={subtask.key}>
                  <div className="subtask-editor-main">
                    <label>
                      <span>Subtask {index + 1}</span>
                      <input
                        aria-label={`Subtask ${index + 1}`}
                        maxLength={160}
                        required
                        value={subtask.title}
                        onChange={(event) => setSubtasks((current) => current.map((item) => item.key === subtask.key
                          ? { ...item, title: event.target.value }
                          : item))}
                      />
                    </label>
                    <label>
                      <span>Assignment</span>
                      <select
                        aria-label={`Assignment for subtask ${index + 1}`}
                        value={subtask.assignmentMode}
                        onChange={(event) => setSubtasks((current) => current.map((item) => item.key === subtask.key
                          ? { ...item, assignmentMode: event.target.value as SubtaskInput["assignmentMode"], profileIds: [] }
                          : item))}
                      >
                        <option value="inherit">Inherit from task</option>
                        <option value="household">Household</option>
                        <option value="explicit">Specific profiles</option>
                      </select>
                    </label>
                  </div>
                  {subtask.assignmentMode === "explicit" ? (
                    <ProfileAssignmentChoices
                      hint="Choose who is responsible for this subtask."
                      legend={`Profiles for subtask ${index + 1}`}
                      selected={subtask.profileIds}
                      onChange={(next) => setSubtasks((current) => current.map((item) => item.key === subtask.key
                        ? { ...item, profileIds: next }
                        : item))}
                    />
                  ) : null}
                  <div className="subtask-editor-actions">
                    <button
                      aria-label={`Move subtask ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => setSubtasks((current) => {
                        const next = [...current];
                        [next[index - 1], next[index]] = [next[index], next[index - 1]];
                        return next;
                      })}
                      type="button"
                    ><ChevronUp size={17} /></button>
                    <button
                      aria-label={`Move subtask ${index + 1} down`}
                      disabled={index === subtasks.length - 1}
                      onClick={() => setSubtasks((current) => {
                        const next = [...current];
                        [next[index], next[index + 1]] = [next[index + 1], next[index]];
                        return next;
                      })}
                      type="button"
                    ><ChevronDown size={17} /></button>
                    <button
                      aria-label={`Remove subtask ${index + 1}`}
                      onClick={() => setSubtasks((current) => current.filter((item) => item.key !== subtask.key))}
                      type="button"
                    ><Trash2 size={16} /></button>
                  </div>
                </div>
              ))}
            </div>
            <button
              className="secondary-button add-subtask-button"
              onClick={() => setSubtasks((current) => [...current, {
                key: crypto.randomUUID(),
                title: "",
                assignmentMode: "inherit",
                profileIds: [],
              }])}
              type="button"
            ><Plus size={17} />Add subtask</button>
          </fieldset>
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <div className="event-dialog-actions"><button className="secondary-button" disabled={saving} onClick={onClose} type="button">Cancel</button><button disabled={saving || !title.trim() || subtasks.some((subtask) => !subtask.title.trim() || (subtask.assignmentMode === "explicit" && subtask.profileIds.length === 0))} type="submit">{saving ? "Saving…" : "Save task"}</button></div>
        </form>
      </section>
    </ModalBackdrop>
  );
}

function taskContainsId(task: ResponsibilityTask, taskId: string | null) {
  return task.id === taskId || task.subtasks.some((subtask) => subtask.id === taskId);
}

function TasksPage() {
  const { state, tasks, error, toggleTask, deleteTask } = useResponsibilities();
  const location = useLocation();
  const { household, profiles } = useHousehold();
  const clock = zonedParts(useNow(), household?.timezone ?? "Australia/Sydney");
  const requestedFilter = new URLSearchParams(location.search).get("filter");
  const [filter, setFilter] = useState<TaskFilter>(["today", "overdue", "upcoming", "completed", "all"].includes(requestedFilter ?? "") ? requestedFilter as TaskFilter : "open");
  const [profileFilter, setProfileFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [editorTask, setEditorTask] = useState<ResponsibilityTask | null | undefined>();
  const focusedTaskId = new URLSearchParams(location.search).get("task");
  const remaining = tasks.filter((task) => task.scheduledToday && !task.completed).length;
  const hasFocusedTask = Boolean(focusedTaskId && tasks.some((task) => taskContainsId(task, focusedTaskId)));
  const filtered = tasks.filter((task) => taskContainsId(task, focusedTaskId) || taskMatches(task, filter, profileFilter, query, clock.date, clock.time));

  useEffect(() => {
    if (!focusedTaskId || !hasFocusedTask) return;
    document.getElementById(`task-${focusedTaskId}`)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [focusedTaskId, hasFocusedTask]);

  return (
    <div className="focused-page">
      <div className="focused-page-heading">
        <div><p className="section-eyebrow">{remaining} remaining today</p><h2>Tasks</h2></div>
        <button onClick={() => setEditorTask(null)} type="button"><Plus size={18} aria-hidden="true" />Add task</button>
      </div>
      {error ? <p className="responsibilities-status" role="status">{error}</p> : null}
      {state === "loading" ? <section className="panel focused-panel"><p className="calendar-data-message">Loading tasks…</p></section> : null}
      {state !== "loading" && tasks.length === 0 ? <section className="panel focused-panel"><p className="empty-state">No tasks yet. Add a task, or add subtasks to create a routine.</p></section> : null}
      <div className="task-filters" role="search" aria-label="Filter tasks">
        <label>Search tasks<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Task, routine, or subtask" /></label>
        <label>Status<select value={filter} onChange={(e) => setFilter(e.target.value as TaskFilter)}>{["open", "today", "overdue", "upcoming", "completed", "all"].map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
        <label>Assigned to<select value={profileFilter} onChange={(e) => setProfileFilter(e.target.value)}><option value="all">Everyone</option><option value="household">Household / unassigned</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <button className="secondary-button" onClick={() => { setFilter("all"); setProfileFilter("all"); setQuery(""); }} type="button">Clear filters</button>
      </div>
      {filter === "upcoming" ? <p>Recurring progress is for today; tomorrow’s occurrence starts fresh.</p> : null}
      {profileFilter !== "all" ? <p>Matching routines include all their subtasks so the household can see the full context.</p> : null}
      {state !== "loading" && tasks.length > 0 && !filtered.length ? <p role="status">No tasks match these filters. Try clearing them.</p> : null}
      <div className="task-card-list">
        {filtered.map((task) => task.subtasks.length ? (
          <section
            className={`panel focused-panel routine-task-card${taskContainsId(task, focusedTaskId) ? " push-target" : ""}`}
            id={`task-${task.id}`}
            key={task.id}
          >
            <div className="routine-task-heading">
              <div>
                <p className="section-eyebrow">{task.timing}</p>
                <h2>{task.title}</h2>
                {task.notes ? <p>{task.notes}</p> : null}
              </div>
              <div className="routine-task-heading-actions">
                <strong className="progress-fraction">{task.subtasks.filter((subtask) => subtask.completed).length}/{task.subtasks.length}</strong>
                <button aria-label={`Edit ${task.title}`} onClick={() => setEditorTask(task)} type="button"><Pencil size={16} aria-hidden="true" /></button>
                <button aria-label={`Delete ${task.title}`} onClick={() => {
                  if (window.confirm(`Delete “${task.title}” and all its subtasks?`)) void deleteTask(task.id);
                }} type="button"><Trash2 size={16} aria-hidden="true" /></button>
              </div>
            </div>
            <div className="progress-track large" aria-label={`${task.subtasks.filter((subtask) => subtask.completed).length} of ${task.subtasks.length} subtasks complete`}>
              <span style={{ width: `${(task.subtasks.filter((subtask) => subtask.completed).length / task.subtasks.length) * 100}%` }} />
            </div>
            <div className="large-list managed-list subtask-list">
              {task.subtasks.map((subtask) => (
                <div
                  className={`managed-list-row${subtask.id === focusedTaskId ? " push-target" : ""}`}
                  id={`task-${subtask.id}`}
                  key={subtask.id}
                >
                  <SubtaskRow item={subtask} onToggle={() => void toggleTask(subtask.id)} parentTitle={task.title} />
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="panel focused-panel task-item-card" id={`task-${task.id}`} key={task.id}>
            <div className={`managed-list-row${task.id === focusedTaskId ? " push-target" : ""}`}>
              <TaskRow onToggle={() => void toggleTask(task.id)} task={task} />
              <div className="managed-row-actions">
                <button aria-label={`Edit ${task.title}`} onClick={() => setEditorTask(task)} type="button"><Pencil size={16} aria-hidden="true" /></button>
                <button aria-label={`Delete ${task.title}`} onClick={() => {
                  if (window.confirm(`Delete “${task.title}”?`)) void deleteTask(task.id);
                }} type="button"><Trash2 size={16} aria-hidden="true" /></button>
              </div>
            </div>
          </section>
        ))}
      </div>
      {editorTask !== undefined ? <TaskEditor task={editorTask ?? undefined} onClose={() => setEditorTask(undefined)} /> : null}
    </div>
  );
}

function ShoppingItemEditor({ item, onClose }: { item?: ShoppingItem; onClose: () => void }) {
  const { createItem, updateItem } = useShopping();
  const [title, setTitle] = useState(item?.title ?? "");
  const [quantity, setQuantity] = useState(item?.quantity?.toString() ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [category, setCategory] = useState(item?.category ?? "Uncategorised");
  const [note, setNote] = useState(item?.note ?? "");
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);
  const categories = shoppingCategories.includes(category as typeof shoppingCategories[number])
    ? shoppingCategories
    : [category, ...shoppingCategories];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    const input: ShoppingItemInput = {
      title,
      quantity: quantity ? Number(quantity) : null,
      unit,
      category,
      note,
    };
    try {
      if (item) await updateItem(item.id, input);
      else await createItem(input);
      onClose();
    } catch {
      setError("The shopping item could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label={item ? "Edit shopping item" : "Create shopping item"} aria-modal="true" className="event-dialog responsibility-editor" role="dialog">
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Shared shopping list</p><h3>{item ? "Edit item" : "Add item"}</h3></div>
          <button aria-label="Close shopping item editor" disabled={saving} onClick={onClose} type="button"><X size={19} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <label><span>Item</span><input maxLength={160} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <div className="shopping-form-grid">
            <label><span>Quantity (optional)</span><input min="0.001" step="any" type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
            <label><span>Unit (optional)</span><input list="shopping-units" maxLength={40} value={unit} onChange={(event) => setUnit(event.target.value)} /></label>
            <label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          </div>
          <datalist id="shopping-units"><option value="g" /><option value="kg" /><option value="ml" /><option value="litres" /><option value="pack" /><option value="bottles" /></datalist>
          <label><span>Note (optional)</span><textarea maxLength={2000} rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></label>
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <div className="event-dialog-actions"><button className="secondary-button" disabled={saving} onClick={onClose} type="button">Cancel</button><button disabled={saving || !title.trim()} type="submit">{saving ? "Saving…" : "Save item"}</button></div>
        </form>
      </section>
    </ModalBackdrop>
  );
}

function ShoppingPage() {
  const {
    state,
    items: shopping,
    history: shoppingHistory,
    error,
    canWrite,
    createItem,
    deleteItem,
    toggleItem,
  } = useShopping();
  const [newItem, setNewItem] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(0);
  const [editorItem, setEditorItem] = useState<ShoppingItem | null | undefined>();
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const active = shopping.filter((item) => !item.completed);
  const completed = shopping
    .filter((item) => item.completed)
    .sort((left, right) => (right.completedAt ?? "").localeCompare(left.completedAt ?? ""));
  const activeByCategory = active.reduce((groups, item) => {
    const group = groups.get(item.category) ?? [];
    group.push(item);
    groups.set(item.category, group);
    return groups;
  }, new Map<string, ShoppingItem[]>());
  const query = newItem.trim().toLocaleLowerCase();
  const activeTitles = new Set(active.map((item) => item.title.toLocaleLowerCase()));
  const suggestions = query
    ? shoppingHistory
        .filter((item) => item.title.toLocaleLowerCase().includes(query))
        .filter((item) => !activeTitles.has(item.title.toLocaleLowerCase()))
        .slice(0, 6)
    : [];
  const showSuggestions = suggestionsOpen && suggestions.length > 0;

  const selectSuggestion = async (suggestion: typeof suggestions[number]) => {
    setSuggestionsOpen(false);
    setSaving(true);
    setActionError(null);
    try {
      await createItem({
        title: suggestion.title,
        category: suggestion.category,
        unit: suggestion.unit ?? undefined,
        note: suggestion.note ?? undefined,
      });
      setNewItem("");
    } catch {
      setActionError("The item could not be added.");
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newItem.trim();
    if (!title) return;
    setSaving(true);
    setActionError(null);
    try {
      await createItem({ title });
      setNewItem("");
      setSuggestionsOpen(false);
    } catch {
      setActionError("The item could not be added.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (item: ShoppingItem) => {
    setActionError(null);
    try {
      await toggleItem(item.id);
    } catch {
      setActionError("The shopping list could not be updated.");
    }
  };

  const remove = async (item: ShoppingItem) => {
    if (!window.confirm(`Delete “${item.title}”?`)) return;
    setActionError(null);
    try {
      await deleteItem(item.id);
    } catch {
      setActionError("The item could not be deleted.");
    }
  };

  const managedRow = (item: ShoppingItem) => (
    <div className="managed-list-row" key={item.id}>
      <ShoppingRow disabled={!canWrite} item={item} onToggle={() => void toggle(item)} />
      <div className="managed-row-actions">
        <button aria-label={`Edit ${item.title}`} disabled={!canWrite} onClick={() => setEditorItem(item)} type="button"><Pencil size={16} aria-hidden="true" /></button>
        <button aria-label={`Delete ${item.title}`} disabled={!canWrite} onClick={() => void remove(item)} type="button"><Trash2 size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );

  return (
    <div className="focused-page">
      <div className="focused-page-heading">
        <div><p className="section-eyebrow">{active.length} items left</p><h2>Shopping</h2></div>
        <button disabled={!canWrite} onClick={() => setEditorItem(null)} type="button"><Plus size={18} aria-hidden="true" />Add with details</button>
      </div>
      {error || actionError ? <p className="responsibilities-status" role="status">{actionError ?? error}</p> : null}
      <div className="shopping-entry">
        <form className="quick-entry" onSubmit={(event) => void submit(event)}>
          <Plus size={21} aria-hidden="true" />
          <input
            aria-activedescendant={
              showSuggestions ? `shopping-suggestion-${highlightedSuggestion}` : undefined
            }
            aria-autocomplete="list"
            aria-controls="shopping-suggestions"
            aria-expanded={showSuggestions}
            aria-label="New shopping item"
            onBlur={() => setSuggestionsOpen(false)}
            onChange={(event) => {
              setNewItem(event.target.value);
              setHighlightedSuggestion(0);
              setSuggestionsOpen(true);
            }}
            onFocus={() => setSuggestionsOpen(true)}
            onKeyDown={(event) => {
              if (!showSuggestions) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setHighlightedSuggestion((current) => (current + 1) % suggestions.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setHighlightedSuggestion(
                  (current) => (current - 1 + suggestions.length) % suggestions.length,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                void selectSuggestion(suggestions[highlightedSuggestion]);
              } else if (event.key === "Escape") {
                setSuggestionsOpen(false);
              }
            }}
            placeholder="Add an item"
            role="combobox"
            disabled={!canWrite}
            value={newItem}
          />
          <button disabled={!canWrite || saving || !newItem.trim()} type="submit">{saving ? "Adding…" : "Add"}</button>
        </form>
        {showSuggestions ? (
          <ul className="shopping-suggestions" id="shopping-suggestions" role="listbox">
            {suggestions.map((suggestion, index) => (
              <li key={suggestion.title}>
                <button
                  aria-selected={index === highlightedSuggestion}
                  className={index === highlightedSuggestion ? "highlighted" : undefined}
                  disabled={saving}
                  id={`shopping-suggestion-${index}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void selectSuggestion(suggestion)}
                  role="option"
                  type="button"
                >
                  {suggestion.title}
                  <span>{[suggestion.category, suggestion.unit].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <section className="panel focused-panel">
        {state === "loading" ? <p className="calendar-data-message">Loading shopping list…</p> : null}
        {state !== "loading" && active.length === 0 ? <p className="empty-state">The shopping list is clear.</p> : null}
        {[...activeByCategory.entries()].map(([category, categoryItems]) => (
          <div className="shopping-category-group" key={category}>
            <div className="shopping-category-heading"><h3>{category}</h3><span>{categoryItems.length}</span></div>
            <div className="large-list managed-list">{categoryItems.map(managedRow)}</div>
          </div>
        ))}
        {completed.length ? (
          <div className="completed-section">
            <p className="section-eyebrow">Completed</p>
            <div className="large-list managed-list">{completed.map(managedRow)}</div>
          </div>
        ) : null}
      </section>
      {editorItem !== undefined ? <ShoppingItemEditor item={editorItem ?? undefined} onClose={() => setEditorItem(undefined)} /> : null}
    </div>
  );
}

export function App() {
  const location = useLocation();
  const { tasks, toggleTask } = useResponsibilities();
  const { canWrite: shoppingCanWrite, items: shopping, toggleItem: toggleShopping } = useShopping();
  const { household } = useHousehold();
  const { refresh: refreshCalendar } = useCalendarReplica();
  const [capture, setCapture] = useState<string | null>(null);

  const todayTasks = tasks.filter((task) => task.scheduledToday);

  return (
    <div className="app-shell">
      <PrimaryNavigation />
      <QuickCapture onSelect={setCapture} />
      <main className="app-main">
        <div className="app-scroll-track">
          <AppHeader />
          <WallDisplay />
          <div className="page-content">
            <Routes>
              <Route
                path="/"
                element={
                  <TodayPage
                    shopping={shopping}
                    shoppingCanWrite={shoppingCanWrite}
                    tasks={todayTasks}
                    toggleShopping={toggleShopping}
                    toggleTask={toggleTask}
                  />
                }
              />
              <Route path="/calendar" element={<CalendarPage key={location.search} />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/tasks" element={<TasksPage key={location.search} />} />
              <Route path="/reminders" element={<RemindersPage />} />
              <Route
                path="/shopping"
                element={<ShoppingPage />}
              />
              <Route path="*" element={<Navigate replace to="/" />} />
            </Routes>
          </div>
        </div>
      </main>
      <PictureMode />
      {capture === "task" ? <TaskEditor onClose={() => setCapture(null)} /> : null}
      {capture === "shopping" ? <ShoppingItemEditor onClose={() => setCapture(null)} /> : null}
      {capture === "reminder" ? <ReminderEditor onClose={() => setCapture(null)} /> : null}
      {capture === "event" ? <EventEditor selectedDate={zonedParts(new Date(), household?.timezone ?? "Australia/Sydney").date} onClose={() => setCapture(null)} onSaved={() => { void refreshCalendar(); }} /> : null}
    </div>
  );
}
