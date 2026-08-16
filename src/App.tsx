import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheckBig,
  Clock3,
  CloudSun,
  House,
  ListChecks,
  MapPin,
  Navigation,
  Plus,
  Settings2,
  ShoppingBasket,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { initialChecklist, initialShopping, initialTasks } from "./data/fixtures";
import type {
  ChecklistItem,
  PlannerEvent,
  ProfileId,
  ShoppingItem,
  TaskItem,
} from "./data/fixtures";
import {
  loadShoppingHistory,
  rememberShoppingItem,
  saveShoppingHistory,
} from "./lib/shoppingHistory";
import { CalendarPage } from "./features/calendar/CalendarPage";
import { useGoogleCalendarEvents } from "./features/calendar/calendarEvents";
import { SettingsPage } from "./features/settings/SettingsPage";
import {
  profileOrHousehold,
  usePlannerProfiles,
} from "./features/household/profilePresentation";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const navigation: NavItem[] = [
  { to: "/", label: "Today", icon: House },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/tasks", label: "Tasks", icon: CircleCheckBig },
  { to: "/checklists", label: "Checklists", icon: ListChecks },
  { to: "/shopping", label: "Shopping", icon: ShoppingBasket },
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
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const date = new Intl.DateTimeFormat("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
  }).format(now);
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";

  return (
    <header className="app-header">
      <div className="header-copy">
        <p className="eyebrow">{date}</p>
        <h1>{greeting}</h1>
        <p className="header-summary">Here’s what the family needs today.</p>
      </div>
      <div className="header-status">
        <div className="weather-pill" aria-label="18 degrees, rain after 3 pm">
          <CloudSun size={22} aria-hidden="true" />
          <span className="weather-temperature">18°</span>
          <span className="weather-detail">Rain after 3 pm</span>
        </div>
        <div className="clock" aria-label={`Current time ${time}`}>
          {time}
        </div>
      </div>
      <ProfileStrip />
    </header>
  );
}

function PrimaryNavigation() {
  return (
    <nav className="primary-navigation" aria-label="Primary navigation">
      <div className="nav-brand" aria-label="Family Planner">
        <img src="/planner-mark.svg" alt="" />
        <span>Planner</span>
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

  return (
    <article className="event-row" style={{ borderLeftColor: event.colour ?? accent.colour }}>
      <div className="event-time">
        <strong>{event.allDay ? "All day" : event.start}</strong>
        {!event.allDay ? <span>{event.end}</span> : null}
      </div>
      <div className="event-copy">
        <div className="event-title-line">
          <h3>{event.title}</h3>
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
  label,
  onToggle,
}: {
  completed: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      aria-checked={completed}
      aria-label={`${completed ? "Mark incomplete" : "Complete"}: ${label}`}
      className={`completion-button${completed ? " checked" : ""}`}
      onClick={onToggle}
      role="checkbox"
      type="button"
    >
      {completed ? <Check size={18} strokeWidth={2.6} aria-hidden="true" /> : null}
    </button>
  );
}

function TaskRow({ task, onToggle }: { task: TaskItem; onToggle: () => void }) {
  return (
    <div className={`item-row${task.completed ? " completed" : ""}`}>
      <CompletionButton completed={task.completed} label={task.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{task.title}</strong>
        <span>{task.timing}</span>
      </div>
      <ProfileDots ids={task.profiles} />
    </div>
  );
}

function ChecklistRow({ item, onToggle }: { item: ChecklistItem; onToggle: () => void }) {
  return (
    <div className={`item-row${item.completed ? " completed" : ""}`}>
      <CompletionButton completed={item.completed} label={item.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{item.title}</strong>
        <span>Morning checklist</span>
      </div>
      <ProfileDots ids={item.profiles} />
    </div>
  );
}

function ShoppingRow({ item, onToggle }: { item: ShoppingItem; onToggle: () => void }) {
  return (
    <div className={`item-row${item.completed ? " completed" : ""}`}>
      <CompletionButton completed={item.completed} label={item.title} onToggle={onToggle} />
      <div className="item-copy">
        <strong>{item.title}</strong>
        <span>{item.detail ?? item.category}</span>
      </div>
      <span className="category-tag">{item.category}</span>
    </div>
  );
}

function TodayPage({
  tasks,
  checklist,
  shopping,
  toggleTask,
  toggleChecklist,
  toggleShopping,
}: {
  tasks: TaskItem[];
  checklist: ChecklistItem[];
  shopping: ShoppingItem[];
  toggleTask: (id: string) => void;
  toggleChecklist: (id: string) => void;
  toggleShopping: (id: string) => void;
}) {
  const checklistDone = checklist.filter((item) => item.completed).length;
  const shoppingOpen = shopping.filter((item) => !item.completed).length;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const { events, state: calendarState, error: calendarError } = useGoogleCalendarEvents(
    todayStart,
    tomorrowStart,
  );
  const [now] = useState(() => Date.now());
  const nextEvent =
    events
      .filter((event) => event.allDay || !event.endDateTime || new Date(event.endDateTime).getTime() > now)
      .sort((left, right) => {
        if (left.allDay !== right.allDay) return left.allDay ? -1 : 1;
        return (left.startDateTime ?? "").localeCompare(right.startDateTime ?? "");
      })[0] ?? null;

  const countdown = (() => {
    if (!nextEvent || nextEvent.allDay || !nextEvent.startDateTime) return nextEvent ? "today" : null;
    const minutes = Math.max(0, Math.round((new Date(nextEvent.startDateTime).getTime() - now) / 60_000));
    if (minutes < 60) return `in ${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return `in ${hours}h${remainder ? ` ${remainder}m` : ""}`;
  })();

  return (
    <div className="dashboard-grid">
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

        <section className="panel schedule-panel">
          <SectionHeader title="Today" eyebrow="Schedule" link={{ label: "Full calendar", to: "/calendar" }} />
          <div className="event-list">
            {calendarState === "loading" ? <p className="calendar-data-message">Loading events…</p> : null}
            {calendarState === "error" ? <p className="calendar-data-message error">{calendarError}</p> : null}
            {calendarState !== "loading" && calendarState !== "error" && events.length === 0 ? (
              <p className="calendar-data-message">No events scheduled today.</p>
            ) : null}
            {events.map((event) => (
              <EventRow event={event} key={event.id} />
            ))}
          </div>
        </section>
      </div>

      <aside className="dashboard-secondary">
        <section className="panel">
          <SectionHeader title="Things to do" eyebrow="Tasks" link={{ label: "All tasks", to: "/tasks" }} />
          <div className="compact-list">
            {tasks.slice(0, 3).map((task) => (
              <TaskRow key={task.id} onToggle={() => toggleTask(task.id)} task={task} />
            ))}
          </div>
        </section>

        <section className="panel">
          <SectionHeader
            title="School morning"
            eyebrow={`${checklistDone} of ${checklist.length} ready`}
            link={{ label: "Open", to: "/checklists" }}
          />
          <div className="progress-track" aria-label={`${checklistDone} of ${checklist.length} checklist items complete`}>
            <span style={{ width: `${(checklistDone / checklist.length) * 100}%` }} />
          </div>
          <div className="compact-list checklist-preview">
            {checklist.map((item) => (
              <ChecklistRow item={item} key={item.id} onToggle={() => toggleChecklist(item.id)} />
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
                key={item.id}
                onClick={() => toggleShopping(item.id)}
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

function TasksPage({ tasks, toggleTask }: { tasks: TaskItem[]; toggleTask: (id: string) => void }) {
  return (
    <div className="focused-page">
      <SectionHeader title="Tasks" eyebrow={`${tasks.filter((task) => !task.completed).length} remaining today`} />
      <section className="panel focused-panel">
        <div className="large-list">
          {tasks.map((task) => (
            <TaskRow key={task.id} onToggle={() => toggleTask(task.id)} task={task} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ChecklistsPage({
  checklist,
  toggleChecklist,
}: {
  checklist: ChecklistItem[];
  toggleChecklist: (id: string) => void;
}) {
  const completed = checklist.filter((item) => item.completed).length;

  return (
    <div className="focused-page">
      <SectionHeader title="Checklists" eyebrow="Recurring routines" />
      <section className="panel focused-panel">
        <div className="checklist-title-row">
          <div>
            <p className="section-eyebrow">Weekdays · starts clean each day</p>
            <h2>School morning</h2>
          </div>
          <strong className="progress-fraction">{completed}/{checklist.length}</strong>
        </div>
        <div className="progress-track large" aria-hidden="true">
          <span style={{ width: `${(completed / checklist.length) * 100}%` }} />
        </div>
        <div className="large-list">
          {checklist.map((item) => (
            <ChecklistRow item={item} key={item.id} onToggle={() => toggleChecklist(item.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ShoppingPage({
  shopping,
  shoppingHistory,
  toggleShopping,
  addShopping,
}: {
  shopping: ShoppingItem[];
  shoppingHistory: string[];
  toggleShopping: (id: string) => void;
  addShopping: (title: string) => void;
}) {
  const [newItem, setNewItem] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(0);
  const active = shopping.filter((item) => !item.completed);
  const completed = shopping.filter((item) => item.completed);
  const query = newItem.trim().toLocaleLowerCase();
  const activeTitles = new Set(active.map((item) => item.title.toLocaleLowerCase()));
  const suggestions = query
    ? shoppingHistory
        .filter((title) => title.toLocaleLowerCase().includes(query))
        .filter((title) => !activeTitles.has(title.toLocaleLowerCase()))
        .slice(0, 6)
    : [];
  const showSuggestions = suggestionsOpen && suggestions.length > 0;

  const selectSuggestion = (title: string) => {
    setNewItem(title);
    setSuggestionsOpen(false);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newItem.trim();
    if (!title) return;
    addShopping(title);
    setNewItem("");
    setSuggestionsOpen(false);
  };

  return (
    <div className="focused-page">
      <SectionHeader title="Shopping" eyebrow={`${active.length} items left`} />
      <div className="shopping-entry">
        <form className="quick-entry" onSubmit={submit}>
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
                selectSuggestion(suggestions[highlightedSuggestion]);
              } else if (event.key === "Escape") {
                setSuggestionsOpen(false);
              }
            }}
            placeholder="Add an item"
            role="combobox"
            value={newItem}
          />
          <button type="submit">Add</button>
        </form>
        {showSuggestions ? (
          <ul className="shopping-suggestions" id="shopping-suggestions" role="listbox">
            {suggestions.map((title, index) => (
              <li key={title}>
                <button
                  aria-selected={index === highlightedSuggestion}
                  className={index === highlightedSuggestion ? "highlighted" : undefined}
                  id={`shopping-suggestion-${index}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(title)}
                  role="option"
                  type="button"
                >
                  {title}
                  <span>Previously bought</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <section className="panel focused-panel">
        <div className="large-list">
          {active.map((item) => (
            <ShoppingRow item={item} key={item.id} onToggle={() => toggleShopping(item.id)} />
          ))}
        </div>
        {completed.length ? (
          <div className="completed-section">
            <p className="section-eyebrow">Completed</p>
            <div className="large-list">
              {completed.map((item) => (
                <ShoppingRow item={item} key={item.id} onToggle={() => toggleShopping(item.id)} />
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function App() {
  const [tasks, setTasks] = useState(initialTasks);
  const [checklist, setChecklist] = useState(initialChecklist);
  const [shopping, setShopping] = useState(initialShopping);
  const [shoppingHistory, setShoppingHistory] = useState(loadShoppingHistory);

  useEffect(() => saveShoppingHistory(shoppingHistory), [shoppingHistory]);

  const toggleTask = (id: string) =>
    setTasks((items) => items.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item)));
  const toggleChecklist = (id: string) =>
    setChecklist((items) => items.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item)));
  const toggleShopping = (id: string) => {
    const item = shopping.find((candidate) => candidate.id === id);
    if (item && !item.completed) {
      setShoppingHistory((history) => rememberShoppingItem(history, item.title));
    }
    setShopping((items) =>
      items.map((candidate) =>
        candidate.id === id ? { ...candidate, completed: !candidate.completed } : candidate,
      ),
    );
  };
  const addShopping = (title: string) =>
    setShopping((items) => [
      ...items,
      { id: crypto.randomUUID(), title, category: "Uncategorised", completed: false },
    ]);

  const content = useMemo(
    () => ({ tasks, checklist, shopping }),
    [tasks, checklist, shopping],
  );

  return (
    <div className="app-shell">
      <PrimaryNavigation />
      <main className="app-main">
        <AppHeader />
        <div className="page-content">
          <Routes>
            <Route
              path="/"
              element={
                <TodayPage
                  checklist={content.checklist}
                  shopping={content.shopping}
                  tasks={content.tasks}
                  toggleChecklist={toggleChecklist}
                  toggleShopping={toggleShopping}
                  toggleTask={toggleTask}
                />
              }
            />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/tasks" element={<TasksPage tasks={tasks} toggleTask={toggleTask} />} />
            <Route
              path="/checklists"
              element={<ChecklistsPage checklist={checklist} toggleChecklist={toggleChecklist} />}
            />
            <Route
              path="/shopping"
              element={
                <ShoppingPage
                  addShopping={addShopping}
                  shopping={shopping}
                  shoppingHistory={shoppingHistory}
                  toggleShopping={toggleShopping}
                />
              }
            />
            <Route path="*" element={<Navigate replace to="/" />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}
