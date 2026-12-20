import { useState } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
import { CalendarCheck2, CalendarDays, Car, ChevronRight, CircleCheckBig, Clock, CloudSun, MapPin, PartyPopper, Plus, RotateCcw, Settings2, ShoppingBasket, UtensilsCrossed, X } from "lucide-react";
import type { PlannerEvent } from "../../data/fixtures";
import { useGoogleCalendarEvents } from "../calendar/calendarEvents";
import { useHousehold } from "../household/HouseholdContext";
import { householdProfile, profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import { useShopping } from "../shopping/ShoppingContext";
import { ShoppingAddBar } from "../shopping/ShoppingPage";
import { RoutineCard, TaskRow } from "../tasks/TasksPage";
import { compareTasks, taskBucket } from "../tasks/taskFormat";
import { travelPlanFor, useTravelPlans } from "../travel/travelPlans";
import { ModalBackdrop, useDialog } from "@homebase/ui";
import { PageHeader } from "../../components/PageHeader";
import { Avatar, AvatarStack, personStyle } from "../../components/people";
import { eventForPerson, tasksForPerson, usePersonFocus } from "./personFocus";
import type { PersonFocus } from "./personFocus";
import { useLinger } from "../../lib/useLinger";
import { DashboardGrid } from "./DashboardGrid";
import type { WidgetDefinition } from "./DashboardGrid";
import { ClockWidget, WeatherWidget } from "./InfoWidgets";
import { useBoardSize, useDashboardLayout } from "./useDashboardLayout";
import { MealsWidget } from "../meals/MealsWidget";
import { usePhoneLayout } from "../shell/phoneLayout";
import { FitList } from "./FitList";
import { defaultLayout, hasWidget, isDefaultLayout, sameBoard, saveLayout } from "./dashboardLayout";
import type { BoardSize, DashboardLayout, WidgetId } from "./dashboardLayout";
import { addDateDays, useNow, zonedInstant, zonedParts } from "../../lib/time";

/** How far ahead the calendar widget looks once today is covered. */
const daysAhead = 7;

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

function eventStartsAt(event: PlannerEvent) {
  return event.startDateTime ? new Date(event.startDateTime).getTime() : 0;
}

function eventLink(event: PlannerEvent) {
  return `/calendar?date=${event.date}&event=${encodeURIComponent(event.id)}`;
}

function byStart(left: PlannerEvent, right: PlannerEvent) {
  return Number(right.allDay ?? false) - Number(left.allDay ?? false)
    || (left.startDateTime ?? "").localeCompare(right.startDateTime ?? "")
    || left.start.localeCompare(right.start);
}

function useEventColour(event: PlannerEvent) {
  const { byId } = usePlannerProfiles();
  return event.colour ?? profileOrHousehold(byId, event.profiles.length === 1 ? event.profiles[0] : undefined).colour;
}

function AgendaItem({ event, state }: { event: PlannerEvent; state: "now" | "later" }) {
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

/** The event that matters most right now: the one on, or the next one. */
function Featured({ event, now, label, timezone }: { event: PlannerEvent; now: number; label: string | null; timezone: string }) {
  const colour = useEventColour(event);
  const plans = useTravelPlans();
  const plan = travelPlanFor(plans, event.title, event.startDateTime, now);
  const starts = eventStartsAt(event);
  const ongoing = starts <= now;
  const minutes = Math.round((starts - now) / 60_000);
  const clock = (iso: string) => new Intl.DateTimeFormat("en-AU", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const when = label ?? (ongoing ? `Now${event.end ? ` · until ${event.end}` : ""}` : `Next · ${untilLabel(minutes)}`);
  const leaveNow = plan ? Date.parse(plan.leave_at) <= now : false;
  return (
    <NavLink className="next-up" style={personStyle(colour)} to={eventLink(event)} aria-label={`${when}: ${event.title}`}>
      <span className="next-up-label">{when}</span>
      <strong className="next-up-title">{event.title}</strong>
      <span className="next-up-meta">
        {event.allDay ? "All day" : `${event.start}${event.end ? ` – ${event.end}` : ""}`}
        {event.location ? <><span aria-hidden="true">·</span><MapPin size={15} aria-hidden="true" /><span className="next-up-place">{event.location}</span></> : null}
      </span>
      {plan && !ongoing ? (
        <span className={`next-up-leave${leaveNow ? " urgent" : ""}`}>
          <Car size={16} aria-hidden="true" />
          {leaveNow ? "Leave now" : `Leave by ${clock(plan.leave_at)}`} · {Math.ceil(plan.duration_seconds / 60)} min drive
        </span>
      ) : null}
      <AvatarStack ids={event.profiles.filter((id) => id !== "family")} size="lg" max={4} />
    </NavLink>
  );
}

function dayHeading(date: string, today: string, timezone: string) {
  if (date === addDateDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long", day: "numeric", month: "short" })
    .format(zonedInstant(date, "12:00", timezone));
}

/**
 * Calendar: what's on now or next, the rest of today, then the coming days for
 * as long as there's room. Past events fold into one line.
 */
function CalendarWidget({ date, now, person, timezone }: { date: string; now: number; person: PersonFocus; timezone: string }) {
  const { byId } = usePlannerProfiles();
  const { events: allEvents, state, error } = useGoogleCalendarEvents(
    zonedInstant(date, "00:00", timezone),
    zonedInstant(addDateDays(date, daysAhead + 1), "00:00", timezone),
  );
  const events = allEvents.filter((event) => eventForPerson(event, person)).sort(byStart);
  const today = events.filter((event) => event.date === date);
  const timedToday = today.filter((event) => !event.allDay);
  const earlier = timedToday.filter((event) => eventEndsAt(event) <= now);
  const laterToday = timedToday.filter((event) => eventEndsAt(event) > now);
  const comingDays = events.filter((event) => event.date > date);
  // Once today is done, lead with the first thing coming up.
  const featured = laterToday[0] ?? comingDays.find((event) => !event.allDay) ?? null;
  const featuredLabel = featured && featured.date !== date
    ? `${dayHeading(featured.date, date, timezone)} · ${featured.allDay ? "all day" : featured.start}`
    : null;
  const allDayToday = today.filter((event) => event.allDay);
  const restToday = laterToday.filter((event) => event !== featured);
  const days = [...new Set(comingDays.map((event) => event.date))];
  const focusedName = person ? byId[person]?.name : null;
  const nothing = state === "ready" && !events.length;

  return (
    <section className="card calendar-widget agenda" aria-labelledby="calendar-widget-title">
      <div className="card-header">
        <h2 className="card-title" id="calendar-widget-title"><span className="card-icon" aria-hidden="true"><CalendarDays size={18} /></span>Calendar</h2>
        <NavLink className="text-link" to="/calendar">Open<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      {state === "loading" && !events.length ? <p className="subtle">Loading your calendar…</p> : null}
      {state === "error" || state === "offline" ? <p className={`calendar-data-message${state === "error" ? " error" : ""}`}>{error}</p> : null}
      {nothing ? (
        <div className="empty compact">
          <CalendarCheck2 size={28} aria-hidden="true" />
          <strong>{focusedName ? `Nothing coming up for ${focusedName}` : "Nothing on the calendar this week"}</strong>
        </div>
      ) : null}
      {featured ? <Featured event={featured} label={featuredLabel} now={now} timezone={timezone} /> : null}
      <FitList
        className="agenda-list"
        more={(hidden) => <NavLink className="text-link more-link" to="/calendar">+{hidden} more<ChevronRight size={16} aria-hidden="true" /></NavLink>}
      >
        {earlier.length && !featuredLabel ? (
          <NavLink className="agenda-earlier" data-fit-count="0" to={`/calendar?date=${date}`}>
            {earlier.length} earlier today
          </NavLink>
        ) : null}
        {allDayToday.length ? (
          <div className="all-day-strip" data-fit-count={allDayToday.length}>
            {allDayToday.map((event) => <AllDayChip event={event} key={event.id} />)}
          </div>
        ) : null}
        {restToday.map((event) => <AgendaItem event={event} key={event.id} state={eventStartsAt(event) <= now ? "now" : "later"} />)}
        {state === "ready" && featured && featured.date === date && !restToday.length && !featuredLabel ? (
          <p className="subtle agenda-done" data-fit-count="0">Nothing else today.</p>
        ) : null}
        {days.flatMap((day) => {
          const dayEvents = comingDays.filter((event) => event.date === day && event !== featured);
          if (!dayEvents.length) return [];
          return [
            <h3 className="agenda-day" data-fit-count="0" key={`day-${day}`}>{dayHeading(day, date, timezone)}</h3>,
            ...dayEvents.map((event) => <AgendaItem event={event} key={event.id} state="later" />),
          ];
        })}
      </FitList>
    </section>
  );
}

function TasksWidget({ date, time, person }: { date: string; time: string; person: PersonFocus }) {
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
        <NavLink className="text-link" to="/tasks">All<ChevronRight size={16} aria-hidden="true" /></NavLink>
      </div>
      {error ? <p className="responsibilities-status" role="status">{error}</p> : null}
      {!open.length ? (
        <div className="empty compact">
          <PartyPopper size={28} aria-hidden="true" />
          <strong>{person ? "Nothing to do today" : "All done for today"}</strong>
        </div>
      ) : null}
      <FitList
        className="list"
        more={(hidden) => <NavLink className="text-link more-link" to="/tasks?filter=today">+{hidden} more<ChevronRight size={16} aria-hidden="true" /></NavLink>}
      >
        {open.map((task) => (task.subtasks.length
          ? <RoutineCard key={task.id} limit={3} onToggle={toggle} task={task} today={date} />
          : <TaskRow key={task.id} onToggle={() => toggle(task.id)} task={task} today={date} />))}
      </FitList>
    </section>
  );
}

/** Shopping on the dashboard is just the count and a quick way to add. */
function ShoppingWidget() {
  const { items, canWrite } = useShopping();
  const [adding, setAdding] = useState(false);
  const toBuy = items.filter((item) => !item.completed).length;
  return (
    <section className="card shopping-tile today-shopping" aria-label="Shopping">
      <NavLink className="shopping-tile-count" to="/shopping" aria-label={`Shopping list, ${toBuy} ${toBuy === 1 ? "item" : "items"} to buy`}>
        <ShoppingBasket size={22} aria-hidden="true" />
        <strong>{toBuy}</strong>
        <span>{toBuy === 1 ? "item to buy" : "items to buy"}</span>
      </NavLink>
      <button aria-label="Add to shopping" className="shopping-tile-add" disabled={!canWrite} onClick={() => setAdding(true)} type="button">
        <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
      </button>
      {adding ? <ShoppingQuickAdd onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

/** Add one or several items without leaving the dashboard. */
function ShoppingQuickAdd({ onClose }: { onClose: () => void }) {
  const ref = useDialog(onClose);
  const { items } = useShopping();
  const toBuy = items.filter((item) => !item.completed).length;
  return (
    <ModalBackdrop>
      <section ref={ref} role="dialog" aria-modal="true" aria-labelledby="shopping-quick-add-title" className="event-dialog shopping-quick-add">
        <div className="event-dialog-heading">
          <h2 id="shopping-quick-add-title">Add to shopping</h2>
          <button aria-label="Close" onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="shopping-quick-add-body">
          <ShoppingAddBar autoFocus compact />
          <div className="shopping-quick-add-footer">
            <span className="subtle">{toBuy} {toBuy === 1 ? "item" : "items"} on the list</span>
            <button className="btn" onClick={onClose} type="button">Done</button>
          </div>
        </div>
      </section>
    </ModalBackdrop>
  );
}

export function TodayPage() {
  const { household } = useHousehold();
  const clock = useNow();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const { date, time } = zonedParts(clock, timezone);
  const { members } = usePlannerProfiles();
  const [person, setPerson] = usePersonFocus(members.map((member) => member.id));
  const now = clock.getTime();
  const board = useBoardSize();
  const saved = useDashboardLayout(board);
  const [params, setParams] = useSearchParams();
  const customizing = params.has("customize");
  // Changes stay a draft until Done, so Cancel leaves the board as it was.
  // A draft belongs to one board size; rotating the screen shows that size's layout.
  const [draft, setDraft] = useState<{ board: BoardSize; layout: DashboardLayout } | null>(null);
  const drafting = customizing && draft && sameBoard(draft.board, board) ? draft : null;
  const layout = drafting ? drafting.layout : saved;
  const title = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long", day: "numeric", month: "long" }).format(clock);
  const phone = usePhoneLayout();

  const finish = (save: boolean) => {
    if (save && drafting) saveLayout(board, drafting.layout);
    setDraft(null);
    setParams({}, { replace: true });
  };

  const widgets: Record<WidgetId, WidgetDefinition> = {
    calendar: { label: "Calendar", icon: <CalendarDays size={20} aria-hidden="true" />, content: <CalendarWidget date={date} now={now} person={person} timezone={timezone} /> },
    tasks: { label: "To do", icon: <CircleCheckBig size={20} aria-hidden="true" />, content: <TasksWidget date={date} person={person} time={time} /> },
    shopping: { label: "Shopping", icon: <ShoppingBasket size={20} aria-hidden="true" />, content: <ShoppingWidget /> },
    meals: { label: "Meals", icon: <UtensilsCrossed size={20} aria-hidden="true" />, content: <MealsWidget today={date} /> },
    weather: { label: "Weather", icon: <CloudSun size={20} aria-hidden="true" />, content: <WeatherWidget /> },
    clock: { label: "Clock", icon: <Clock size={20} aria-hidden="true" />, content: <ClockWidget /> },
  };

  // Phones skip the board: a compact header, then the widgets as one list.
  if (phone && !customizing) {
    return (
      <div className="page today-page phone-today">
        <PageHeader
          actions={(
            <nav className="phone-today-links" aria-label="More">
              <NavLink aria-label="Meals" className="icon-link nav-meals" to="/meals"><UtensilsCrossed size={20} aria-hidden="true" /></NavLink>
              <NavLink aria-label="Settings" className="icon-link nav-settings" to="/settings"><Settings2 size={20} aria-hidden="true" /></NavLink>
            </nav>
          )}
          hideClock
          title={new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long", day: "numeric", month: "short" }).format(clock)}
        />
        {members.length > 1 ? <PersonFocusPicker onChange={setPerson} person={person} /> : null}
        <div className="phone-today-stack">
          {widgets.calendar.content}
          {widgets.tasks.content}
          {widgets.meals.content}
          {widgets.shopping.content}
        </div>
      </div>
    );
  }

  return (
    <div className={`page today-page${customizing ? " customizing" : ""}`}>
      {customizing ? (
        <PageHeader
          actions={(
            <div className="customize-actions">
              <button className="btn btn-ghost" disabled={isDefaultLayout(layout, board)} onClick={() => setDraft({ board, layout: defaultLayout(board) })} type="button">
                <RotateCcw size={16} aria-hidden="true" />Reset
              </button>
              <button className="btn btn-secondary" onClick={() => finish(false)} type="button">Cancel</button>
              <button className="btn" onClick={() => finish(true)} type="button">Done</button>
            </div>
          )}
          hideClock
          hideWeather
          subtitle={`${board.cols} × ${board.rows} board for this screen · drag to move, drag the corner to resize, tap + to add`}
          title="Customize dashboard"
        />
      ) : (
        <PageHeader
          actions={members.length > 1 ? <PersonFocusPicker onChange={setPerson} person={person} /> : null}
          hideClock={hasWidget(layout, "clock")}
          hideWeather={hasWidget(layout, "weather")}
          large
          title={title}
        />
      )}
      <DashboardGrid
        board={board}
        customizing={customizing}
        layout={layout}
        onChange={(next) => setDraft({ board, layout: next })}
        widgets={widgets}
      />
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
