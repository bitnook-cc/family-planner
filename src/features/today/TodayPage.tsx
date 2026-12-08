import { NavLink } from "react-router-dom";
import { CalendarCheck2, CalendarDays, ChevronRight, CircleCheckBig, MapPin, PartyPopper, ShoppingBasket, Sunrise } from "lucide-react";
import type { PlannerEvent } from "../../data/fixtures";
import { useGoogleCalendarEvents } from "../calendar/calendarEvents";
import { useHousehold } from "../household/HouseholdContext";
import { householdProfile, profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import { useShopping } from "../shopping/ShoppingContext";
import { ShoppingAddBar, ShoppingRow } from "../shopping/ShoppingPage";
import { RoutineCard, TaskRow } from "../tasks/TasksPage";
import { compareTasks, taskBucket } from "../tasks/taskFormat";
import { scheduledTomorrow } from "../dashboard/planning";
import { TravelPanel } from "../travel/TravelPanel";
import { WeatherPanel } from "../weather/WeatherDisplay";
import { PageHeader } from "../../components/PageHeader";
import { Avatar, AvatarStack, personStyle } from "../../components/people";
import { eventForPerson, possessive, tasksForPerson, usePersonFocus } from "./personFocus";
import type { PersonFocus } from "./personFocus";
import { useLinger } from "../../lib/useLinger";
import { addDateDays, useNow, zonedInstant, zonedParts } from "../../lib/time";

function greeting(hour: number) {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function untilLabel(minutes: number) {
  if (minutes <= 0) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${rest} min` : ""}`;
}

function eventEndsAt(event: PlannerEvent) {
  return event.endDateTime ? new Date(event.endDateTime).getTime() : Number.POSITIVE_INFINITY;
}

function eventLink(event: PlannerEvent) {
  return `/calendar?date=${event.date}&event=${encodeURIComponent(event.id)}`;
}

function useEventColour(event: PlannerEvent) {
  const { byId } = usePlannerProfiles();
  return event.colour ?? profileOrHousehold(byId, event.profiles.length === 1 ? event.profiles[0] : undefined).colour;
}

function AgendaItem({ event, state }: { event: PlannerEvent; state: "past" | "now" | "next" | "later" }) {
  const colour = useEventColour(event);
  const progress = (event.multiDayTotal ?? 1) > 1 ? `${event.multiDayIndex}/${event.multiDayTotal}` : null;
  return (
    <NavLink className={`agenda-item ${state}`} style={personStyle(colour)} to={eventLink(event)}>
      <span className="agenda-time">
        <strong>{event.allDay ? "All day" : event.start}</strong>
        {!event.allDay && event.end ? <span>{event.end}</span> : null}
      </span>
      <span className="agenda-bar" aria-hidden="true" />
      <span className="agenda-copy">
        <span className="agenda-title">
          {event.title}
          {progress ? <span className="multi-day-count">{progress}</span> : null}
          {state === "now" ? <span className="badge accent">Now</span> : null}
        </span>
        {event.location ? <span className="agenda-meta"><MapPin size={14} aria-hidden="true" />{event.location}</span> : null}
      </span>
      <AvatarStack ids={event.profiles.filter((id) => id !== "family")} />
    </NavLink>
  );
}

function NextUp({ event, now }: { event: PlannerEvent; now: number }) {
  const colour = useEventColour(event);
  const starts = event.startDateTime ? new Date(event.startDateTime).getTime() : now;
  const ongoing = starts <= now;
  const minutes = Math.round((starts - now) / 60_000);
  return (
    <NavLink className="next-up" style={personStyle(colour)} to={eventLink(event)} aria-labelledby="next-up-title">
      <span className="next-up-label">{ongoing ? "Happening now" : `Next up · ${untilLabel(minutes)}`}</span>
      <h2 id="next-up-title">{event.title}</h2>
      <span className="next-up-meta">
        {event.allDay ? "All day" : `${event.start}${event.end ? ` – ${event.end}` : ""}`}
        {event.location ? <><span aria-hidden="true">·</span><MapPin size={15} aria-hidden="true" />{event.location}</> : null}
      </span>
      <AvatarStack ids={event.profiles.filter((id) => id !== "family")} size="lg" max={4} />
    </NavLink>
  );
}

function TomorrowSection({ date, emphasised, person }: { date: string; emphasised: boolean; person: PersonFocus }) {
  const { household } = useHousehold();
  const { tasks } = useResponsibilities();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const { events: allEvents, state } = useGoogleCalendarEvents(
    zonedInstant(date, "00:00", timezone),
    zonedInstant(addDateDays(date, 1), "00:00", timezone),
  );
  const events = allEvents.filter((event) => eventForPerson(event, person));
  const planned = tasksForPerson(tasks, person).filter((task) => scheduledTomorrow(task, date));
  const sorted = [...events].sort((left, right) => Number(right.allDay ?? false) - Number(left.allDay ?? false)
    || (left.startDateTime ?? "").localeCompare(right.startDateTime ?? ""));
  return (
    <section className={`tomorrow${emphasised ? " emphasised" : ""}`} aria-labelledby="tomorrow-title">
      <div className="card-header">
        <h2 className="card-title" id="tomorrow-title"><span className="card-icon" aria-hidden="true"><Sunrise size={18} /></span>Tomorrow</h2>
        <NavLink className="text-link" to={`/calendar?date=${date}`}>See calendar<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      {state === "loading" ? <p className="subtle">Loading…</p> : null}
      {state === "ready" && !events.length ? <p className="subtle">Nothing on the calendar.</p> : null}
      <ul className="tomorrow-list">
        {sorted.slice(0, 4).map((event) => (
          <li key={event.id}>
            <span className="tomorrow-time">{event.allDay ? "All day" : event.start}</span>
            <span className="tomorrow-title">{event.title}</span>
            <AvatarStack ids={event.profiles.filter((id) => id !== "family")} />
          </li>
        ))}
      </ul>
      {sorted.length > 4 ? <p className="subtle">+{sorted.length - 4} more</p> : null}
      {planned.length ? (
        <NavLink className="text-link" to="/tasks?filter=upcoming">
          {planned.length} {planned.length === 1 ? "task" : "tasks"} planned
          <ChevronRight size={16} aria-hidden="true" />
        </NavLink>
      ) : null}
    </section>
  );
}

function TodayTasks({ date, time, person }: { date: string; time: string; person: PersonFocus }) {
  const { tasks: allTasks, toggleTask, error } = useResponsibilities();
  const tasks = tasksForPerson(allTasks, person);
  const { hold, isHeld } = useLinger();
  const open = tasks
    .filter((task) => task.scheduledToday && (!task.completed || isHeld(task.id)))
    .sort((left, right) => {
      const rank = { overdue: 0, today: 1, someday: 2, upcoming: 3, done: 1 } as const;
      return rank[taskBucket(left, date, time)] - rank[taskBucket(right, date, time)] || compareTasks(left, right);
    });
  const remaining = tasks.filter((task) => task.scheduledToday && !task.completed).length;
  const shown = open.slice(0, 6);
  const toggle = (id: string) => {
    hold(id);
    const parent = allTasks.find((task) => task.subtasks.some((subtask) => subtask.id === id));
    if (parent) hold(parent.id);
    void toggleTask(id);
  };

  return (
    <section className="card today-tasks" aria-labelledby="today-tasks-title">
      <div className="card-header">
        <h2 className="card-title" id="today-tasks-title"><span className="card-icon" aria-hidden="true"><CircleCheckBig size={18} /></span>To do <span className="count">{remaining}</span></h2>
        <NavLink className="text-link" to="/tasks">All tasks<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      {error ? <p className="responsibilities-status" role="status">{error}</p> : null}
      {!shown.length ? (
        <div className="empty compact">
          <PartyPopper size={28} aria-hidden="true" />
          <strong>{person ? "Nothing to do today" : "All done for today"}</strong>
        </div>
      ) : null}
      <div className="list">
        {shown.filter((task) => !task.subtasks.length).map((task) => (
          <TaskRow key={task.id} onToggle={() => toggle(task.id)} task={task} today={date} />
        ))}
      </div>
      {shown.filter((task) => task.subtasks.length).map((task) => (
        <RoutineCard key={task.id} limit={3} onToggle={toggle} task={task} today={date} />
      ))}
      {open.length > shown.length ? (
        <NavLink className="text-link more-link" to="/tasks?filter=today">+{open.length - shown.length} more</NavLink>
      ) : null}
    </section>
  );
}

function TodayShopping() {
  const { items, toggleItem, canWrite } = useShopping();
  const { hold, isHeld } = useLinger();
  const active = items.filter((item) => !item.completed || isHeld(item.id));
  const toBuy = items.filter((item) => !item.completed).length;
  return (
    <section className="card today-shopping" aria-labelledby="today-shopping-title">
      <div className="card-header">
        <h2 className="card-title" id="today-shopping-title"><span className="card-icon" aria-hidden="true"><ShoppingBasket size={18} /></span>Shopping <span className="count">{toBuy}</span></h2>
        <NavLink className="text-link" to="/shopping">Open list<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      <ShoppingAddBar compact />
      <div className="list">
        {active.slice(0, 5).map((item) => (
          <ShoppingRow
            disabled={!canWrite}
            item={item}
            key={item.id}
            onToggle={() => { if (!item.completed) hold(item.id); void toggleItem(item.id); }}
          />
        ))}
      </div>
      {active.length > 5 ? <NavLink className="text-link more-link" to="/shopping">+{active.length - 5} more</NavLink> : null}
    </section>
  );
}

export function TodayPage() {
  const { household } = useHousehold();
  const clock = useNow();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const { date, time } = zonedParts(clock, timezone);
  const hour = Number(time.slice(0, 2));
  const { events: allEvents, state, error } = useGoogleCalendarEvents(
    zonedInstant(date, "00:00", timezone),
    zonedInstant(addDateDays(date, 1), "00:00", timezone),
  );
  const { members, byId } = usePlannerProfiles();
  const [person, setPerson] = usePersonFocus(members.map((member) => member.id));
  const events = person ? allEvents.filter((event) => eventForPerson(event, person)) : allEvents;
  const now = clock.getTime();
  const allDay = events.filter((event) => event.allDay);
  const timed = events
    .filter((event) => !event.allDay)
    .sort((left, right) => (left.startDateTime ?? "").localeCompare(right.startDateTime ?? "") || left.start.localeCompare(right.start));
  const upcoming = timed.filter((event) => eventEndsAt(event) > now);
  const next = upcoming[0] ?? null;
  const itemState = (event: PlannerEvent): "past" | "now" | "next" | "later" => {
    if (eventEndsAt(event) <= now) return "past";
    const starts = event.startDateTime ? new Date(event.startDateTime).getTime() : 0;
    if (starts <= now) return "now";
    return event.id === next?.id ? "next" : "later";
  };
  const title = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long", day: "numeric", month: "long" }).format(clock);
  const focusedName = person ? byId[person]?.name : null;
  const weekday = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long" }).format(clock);
  const dayMonth = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, day: "numeric", month: "long" }).format(clock);

  return (
    <div className="page today-page">
      <PageHeader
        actions={members.length > 1 ? <PersonFocusPicker onChange={setPerson} person={person} /> : null}
        large
        subtitle={focusedName ? `${greeting(hour)} · ${dayMonth}` : greeting(hour)}
        title={focusedName ? `${possessive(focusedName)} ${weekday}` : title}
      />
      <div className="today-grid">
        <div className="today-main">
          {next ? <NextUp event={next} now={now} /> : null}
          <section className="card agenda" aria-labelledby="agenda-title">
            <div className="card-header">
              <h2 className="card-title" id="agenda-title"><span className="card-icon" aria-hidden="true"><CalendarDays size={18} /></span>Today <span className="count">{events.length ? `${events.length} ${events.length === 1 ? "event" : "events"}` : ""}</span></h2>
              <NavLink className="text-link" to="/calendar">Calendar<ChevronRight size={16} aria-hidden="true" /></NavLink>
            </div>
            {state === "loading" ? <p className="subtle">Loading your calendar…</p> : null}
            {state === "error" || state === "offline" ? <p className={`calendar-data-message${state === "error" ? " error" : ""}`}>{error}</p> : null}
            {allDay.length ? (
              <div className="all-day-strip">
                {allDay.map((event) => <AllDayChip event={event} key={event.id} />)}
              </div>
            ) : null}
            {state !== "loading" && !timed.length ? (
              <div className="empty compact">
                <CalendarCheck2 size={28} aria-hidden="true" />
                <strong>{focusedName ? `Nothing scheduled for ${focusedName}` : "Nothing scheduled today"}</strong>
              </div>
            ) : null}
            <div className="agenda-list">
              {timed.map((event, index) => {
                const eventState = itemState(event);
                const previous = index > 0 ? itemState(timed[index - 1]) : "past";
                const showNowLine = eventState !== "past" && eventState !== "now" && (index === 0 ? true : previous === "past");
                return (
                  <div key={event.id}>
                    {showNowLine && index > 0 ? <div className="now-line" aria-hidden="true"><span>Now</span></div> : null}
                    <AgendaItem event={event} state={eventState} />
                  </div>
                );
              })}
              {timed.length > 0 && !upcoming.length ? <p className="subtle agenda-done">That’s everything for today.</p> : null}
            </div>
            <TomorrowSection date={addDateDays(date, 1)} emphasised={hour >= 17} person={person} />
          </section>
        </div>
        <div className="today-side">
          <TodayTasks date={date} person={person} time={time} />
          <TodayShopping />
          <TravelPanel />
          <WeatherPanel />
        </div>
      </div>
    </div>
  );
}

/** Compact avatar row: show only one person's day. */
function PersonFocusPicker({ person, onChange }: { person: PersonFocus; onChange: (person: PersonFocus) => void }) {
  const { members } = usePlannerProfiles();
  return (
    <div className="person-focus" role="group" aria-label="Show the day for">
      <button
        aria-pressed={!person}
        className="person-focus-everyone"
        onClick={() => onChange(null)}
        style={personStyle(householdProfile.colour)}
        type="button"
      >
        Everyone
      </button>
      {members.map((member) => (
        <button
          aria-label={member.name}
          aria-pressed={person === member.id}
          className="person-focus-person"
          key={member.id}
          onClick={() => onChange(person === member.id ? null : member.id)}
          style={personStyle(member.colour)}
          title={member.name}
          type="button"
        >
          <Avatar profile={member} size="lg" />
        </button>
      ))}
    </div>
  );
}

function AllDayChip({ event }: { event: PlannerEvent }) {
  const colour = useEventColour(event);
  const progress = (event.multiDayTotal ?? 1) > 1 ? `${event.multiDayIndex}/${event.multiDayTotal}` : null;
  return (
    <NavLink className="all-day-chip" style={personStyle(colour)} to={eventLink(event)}>
      <span>{event.title}</span>
      {progress ? <span className="multi-day-count">{progress}</span> : null}
    </NavLink>
  );
}
