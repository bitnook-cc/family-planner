import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { ChevronLeft, ChevronRight, MapPin, Plus } from "lucide-react";
import { useLocation } from "react-router-dom";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import { PageHeader } from "../../components/PageHeader";
import { Avatar, personStyle } from "../../components/people";
import { useNow, zonedInstant, zonedParts } from "../../lib/time";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { useGoogleCalendarEvents } from "./calendarEvents";
import { EventDetails } from "./EventDetails";
import { EventEditor } from "./EventEditor";
import { eventLanes } from "./eventLanes";

type CalendarView = "day" | "week" | "month";

const DAY_MINUTES = 24 * 60;
const hourMarkers = Array.from({ length: 24 }, (_, index) => index);
const fullDateFormat = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthFormat = new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" });
const rangeFormat = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "long", year: "numeric" });

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function startOfWeek(date: Date, weekStart = 1) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  const daysSinceStart = (result.getDay() - weekStart + 7) % 7;
  result.setDate(result.getDate() - daysSinceStart);
  return result;
}

function weekFor(date: Date, weekStart = 1) {
  const first = startOfWeek(date, weekStart);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(first, index);
    return {
      date: dateKey(day),
      day: new Intl.DateTimeFormat("en-AU", { weekday: "short" }).format(day),
      number: String(day.getDate()),
      label: fullDateFormat.format(day),
    };
  });
}

function monthGridFor(date: Date, weekStart = 1) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const gridStart = startOfWeek(first, weekStart);
  return Array.from({ length: 42 }, (_, index) => {
    const day = addDays(gridStart, index);
    return {
      date: dateKey(day),
      dayNumber: day.getDate(),
      inMonth: day.getMonth() === date.getMonth(),
      label: fullDateFormat.format(day),
    };
  });
}

function formatHour(hour: number) {
  if (hour === 0) return "12 am";
  if (hour === 12) return "12 pm";
  return hour > 12 ? `${hour - 12} pm` : `${hour} am`;
}

function timeToMinutes(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s+(am|pm)$/i);
  if (!match) return 0;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour === 12) hour = 0;
  if (match[3].toLocaleLowerCase() === "pm") hour += 12;
  return hour * 60 + minute;
}

/** "8:00 am – 9:30 am" becomes "8:00 – 9:30 am" when both share a period. */
function shortTimeRange(start: string, end: string) {
  if (!end) return start;
  const startPeriod = start.slice(-2);
  return startPeriod === end.slice(-2) ? `${start.slice(0, -3)} – ${end}` : `${start} – ${end}`;
}

function isMultiDayEvent(event: PlannerEvent) {
  return (event.multiDayTotal ?? 1) > 1;
}

function isTimedEvent(event: PlannerEvent) {
  return !event.allDay && !isMultiDayEvent(event);
}

function multiDayText(event: PlannerEvent) {
  return isMultiDayEvent(event) ? `${event.multiDayIndex}/${event.multiDayTotal}` : null;
}

function calendarEventOrder(left: PlannerEvent, right: PlannerEvent) {
  if (isMultiDayEvent(left) !== isMultiDayEvent(right)) return isMultiDayEvent(left) ? -1 : 1;
  if (Boolean(left.allDay) !== Boolean(right.allDay)) return left.allDay ? -1 : 1;
  return timeToMinutes(left.start) - timeToMinutes(right.start) || left.title.localeCompare(right.title);
}

function eventSpan(event: PlannerEvent) {
  const start = timeToMinutes(event.start);
  let end = timeToMinutes(event.end);
  if (end <= start) end = DAY_MINUTES;
  return { start, end };
}

function isHouseholdEvent(event: PlannerEvent) {
  return event.profiles.length === 0 || event.profiles.includes("family");
}

function eventBelongsInDayColumn(event: PlannerEvent, columnId: ProfileId, householdView = false) {
  if (householdView) return true;
  return columnId === "family"
    ? isHouseholdEvent(event)
    : !isHouseholdEvent(event) && event.profiles.includes(columnId);
}

/** The colour an event is drawn in: a local override, else its column's person, else its first person. */
function useEventColour(event: PlannerEvent, accentId?: ProfileId) {
  const { byId } = usePlannerProfiles();
  if (event.colour) return event.colour;
  const id = isHouseholdEvent(event) ? "family" : (accentId ?? event.profiles[0]);
  return profileOrHousehold(byId, id).colour;
}

function useToday() {
  const { household } = useHousehold();
  const now = useNow();
  const parts = zonedParts(now, household?.timezone ?? "Australia/Sydney");
  const [hour, minute] = parts.time.split(":").map(Number);
  return { today: parts.date, minutes: hour * 60 + minute };
}

function CalendarEventBlock({ event, accentId, onSelect, lane }: {
  event: PlannerEvent;
  accentId?: ProfileId;
  onSelect: (event: PlannerEvent) => void;
  lane?: { lane: number; count: number };
}) {
  const colour = useEventColour(event, accentId);
  const { start, end } = eventSpan(event);
  const duration = end - start;
  const compact = duration < 60;
  const style = {
    ...personStyle(colour),
    top: `${(start / DAY_MINUTES) * 100}%`,
    height: `calc(${(duration / DAY_MINUTES) * 100}% - 2px)`,
    ...(lane && lane.count > 1
      ? { left: `calc(${(lane.lane * 100) / lane.count}% + 2px)`, right: `calc(${100 - ((lane.lane + 1) * 100) / lane.count}% + 2px)` }
      : {}),
  } as CSSProperties;

  return (
    <button
      aria-label={`${event.title}, ${event.start} to ${event.end}`}
      className={`calendar-event-block${compact ? " compact" : duration < 90 ? " short" : ""}${lane && lane.count > 1 ? " narrow" : ""}`}
      onClick={() => onSelect(event)}
      style={style}
      title={event.location ? `${event.title} · ${event.location}` : event.title}
      type="button"
    >
      <strong>{event.title}</strong>
      {!compact ? <span className="calendar-event-time">{shortTimeRange(event.start, event.end)}</span> : null}
      {!compact && duration >= 90 && event.location ? (
        <span className="calendar-event-location"><MapPin size={12} aria-hidden="true" />{event.location}</span>
      ) : null}
    </button>
  );
}

function AllDayEvent({ event, accentId, onSelect }: { event: PlannerEvent; accentId?: ProfileId; onSelect: (event: PlannerEvent) => void }) {
  const colour = useEventColour(event, accentId);
  const progress = multiDayText(event);
  return (
    <button
      aria-label={progress ? `${event.title}, day ${event.multiDayIndex} of ${event.multiDayTotal}` : event.title}
      className="calendar-all-day-event"
      onClick={() => onSelect(event)}
      style={personStyle(colour)}
      title={event.title}
      type="button"
    >
      <span>{event.title}</span>
      {progress ? <strong className="multi-day-count">{progress}</strong> : null}
    </button>
  );
}

function TimeAxis({ nowMinutes }: { nowMinutes?: number }) {
  return (
    <div className="calendar-time-axis" aria-hidden="true">
      {hourMarkers.map((hour) => (
        <span key={hour} style={{ top: `${(hour / 24) * 100}%` }}>{hour === 0 ? "" : formatHour(hour)}</span>
      ))}
      {nowMinutes !== undefined ? (
        <div className="calendar-current-time-anchor" data-calendar-current-time style={{ top: `${(nowMinutes / DAY_MINUTES) * 100}%` }} />
      ) : null}
    </div>
  );
}

function TimeColumn({ children, nowMinutes, nowDot = false, isToday = false }: {
  children: ReactNode;
  nowMinutes?: number;
  nowDot?: boolean;
  isToday?: boolean;
}) {
  return (
    <div className={`calendar-time-column${isToday ? " today" : ""}`}>
      {children}
      {nowMinutes !== undefined ? (
        <div aria-hidden="true" className={`calendar-now-line${nowDot ? " with-dot" : ""}`} style={{ top: `${(nowMinutes / DAY_MINUTES) * 100}%` }} />
      ) : null}
    </div>
  );
}

/** Scrolls the time grid to "now" (or the morning) once, when a timed view first appears. */
function useInitialScroll(ref: RefObject<HTMLDivElement | null>, minutes: number | undefined) {
  const positioned = useRef(false);
  useEffect(() => {
    const scroller = ref.current;
    if (positioned.current || !scroller) return;
    positioned.current = true;
    const body = scroller.querySelector<HTMLElement>(".calendar-canvas-body");
    const header = scroller.querySelector<HTMLElement>(".calendar-canvas-header");
    if (!body || !body.offsetHeight) return;
    const hour = body.offsetHeight / 24;
    const target = minutes === undefined ? 7 * hour : (minutes / 60) * hour - Math.max(scroller.clientHeight - (header?.offsetHeight ?? 0), 0) / 3;
    scroller.scrollTop = Math.max(0, target);
  }, [minutes, ref]);
}

function DayView({ selectedDate, week, events, householdView, onHouseholdViewChange, onSelectDate, onSelectEvent }: {
  selectedDate: string;
  week: ReturnType<typeof weekFor>;
  events: PlannerEvent[];
  householdView: boolean;
  onHouseholdViewChange: (enabled: boolean) => void;
  onSelectDate: (date: string) => void;
  onSelectEvent: (event: PlannerEvent) => void;
}) {
  const { members, byId } = usePlannerProfiles();
  const { today, minutes } = useToday();
  const scrollRef = useRef<HTMLDivElement>(null);
  const dayEvents = events.filter((event) => event.date === selectedDate);
  const columnIds: ProfileId[] = householdView
    ? ["family"]
    : [...(dayEvents.some(isHouseholdEvent) ? ["family"] : []), ...members.map((profile) => profile.id)];
  const topEvents = dayEvents.filter((event) => !isTimedEvent(event)).sort(calendarEventOrder);
  const isToday = selectedDate === today;
  const nowMinutes = isToday ? minutes : undefined;
  useInitialScroll(scrollRef, nowMinutes);

  return (
    <section aria-label="Daily calendar" className={`calendar-view-panel${householdView ? " household-view" : ""}`}>
      <div className="calendar-sticky-view-header calendar-view-summary">
        <div aria-label="Day picker" className="day-picker-scroll" role="region" tabIndex={0}>
          <div aria-label="Select day" className="week-strip" role="group">
            {week.map((day) => (
              <button
                aria-label={day.label}
                aria-pressed={selectedDate === day.date}
                className={day.date === today ? "today" : undefined}
                key={day.date}
                onClick={() => onSelectDate(day.date)}
                type="button"
              >
                <span>{day.day}</span>
                <strong>{day.number}</strong>
              </button>
            ))}
          </div>
        </div>
        <div className="calendar-day-view-options">
          <label className="calendar-household-toggle">
            <span>Household view</span>
            <button
              aria-checked={householdView}
              aria-label="Household view"
              className="household-view-switch"
              onClick={() => onHouseholdViewChange(!householdView)}
              role="switch"
              title="Show every event once in a single Household column"
              type="button"
            >
              <span aria-hidden="true" />
            </button>
          </label>
          <span className="calendar-event-count">{dayEvents.length} {dayEvents.length === 1 ? "event" : "events"}</span>
        </div>
      </div>
      <div className="calendar-canvas-scroll" ref={scrollRef}>
        <div className="calendar-canvas calendar-day-canvas" style={{ "--cols": columnIds.length } as CSSProperties}>
          <div className="calendar-canvas-header">
            <div className="calendar-columns calendar-heading-row">
              <div aria-hidden="true" className="calendar-corner" />
              {columnIds.map((id) => {
                const profile = profileOrHousehold(byId, id);
                return (
                  <div className="calendar-member-heading" key={id} style={personStyle(profile.colour)}>
                    <Avatar profile={profile} size="sm" />
                    <strong>{profile.name}</strong>
                  </div>
                );
              })}
            </div>
            {topEvents.length ? (
              <div className="calendar-columns calendar-all-day-row">
                <span className="calendar-corner" title="All-day and multi-day events">All day</span>
                {columnIds.map((id) => (
                  <div key={id}>
                    {topEvents
                      .filter((event) => eventBelongsInDayColumn(event, id, householdView))
                      .map((event) => <AllDayEvent accentId={householdView ? undefined : id} event={event} key={`${id}-${event.id}`} onSelect={onSelectEvent} />)}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="calendar-canvas-body calendar-columns">
            <TimeAxis nowMinutes={nowMinutes} />
            {columnIds.map((id, index) => {
              const columnEvents = dayEvents.filter((event) => isTimedEvent(event) && eventBelongsInDayColumn(event, id, householdView));
              const lanes = eventLanes(columnEvents);
              return (
                <TimeColumn key={id} nowDot={index === 0} nowMinutes={nowMinutes}>
                  {columnEvents.map((event) => (
                    <CalendarEventBlock
                      accentId={householdView ? undefined : id}
                      event={event}
                      key={`${id}-${event.id}`}
                      lane={lanes.get(event.id)}
                      onSelect={onSelectEvent}
                    />
                  ))}
                </TimeColumn>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function WeekView({ week, events, onSelectDate, onSelectEvent }: {
  week: ReturnType<typeof weekFor>;
  events: PlannerEvent[];
  onSelectDate: (date: string) => void;
  onSelectEvent: (event: PlannerEvent) => void;
}) {
  const { today, minutes } = useToday();
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekEvents = events.filter((event) => week.some((day) => day.date === event.date));
  const topEvents = weekEvents.filter((event) => !isTimedEvent(event)).sort(calendarEventOrder);
  const includesToday = week.some((day) => day.date === today);
  useInitialScroll(scrollRef, includesToday ? minutes : undefined);

  return (
    <section aria-label="Weekly calendar" className="calendar-view-panel">
      <div className="calendar-canvas-scroll" ref={scrollRef}>
        <div className="calendar-canvas calendar-week-canvas" style={{ "--cols": 7 } as CSSProperties}>
          <div className="calendar-canvas-header">
            <div className="calendar-columns calendar-heading-row">
              <div aria-hidden="true" className="calendar-corner" />
              {week.map((day) => (
                <button
                  aria-label={`Show ${day.label}`}
                  className={`calendar-week-heading${day.date === today ? " today" : ""}`}
                  key={day.date}
                  onClick={() => onSelectDate(day.date)}
                  type="button"
                >
                  <span>{day.day}</span>
                  <strong>{day.number}</strong>
                </button>
              ))}
            </div>
            {topEvents.length ? (
              <div className="calendar-columns calendar-all-day-row">
                <span className="calendar-corner" title="All-day and multi-day events">All day</span>
                {week.map((day) => (
                  <div key={day.date}>
                    {topEvents
                      .filter((event) => event.date === day.date)
                      .map((event) => <AllDayEvent event={event} key={event.id} onSelect={onSelectEvent} />)}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="calendar-canvas-body calendar-columns">
            <TimeAxis nowMinutes={includesToday ? minutes : undefined} />
            {week.map((day) => {
              const dayEvents = weekEvents.filter((event) => isTimedEvent(event) && event.date === day.date);
              const lanes = eventLanes(dayEvents);
              const isToday = day.date === today;
              return (
                <TimeColumn isToday={isToday} key={day.date} nowDot={isToday} nowMinutes={isToday ? minutes : undefined}>
                  {dayEvents.map((event) => (
                    <CalendarEventBlock event={event} key={event.id} lane={lanes.get(event.id)} onSelect={onSelectEvent} />
                  ))}
                </TimeColumn>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function MonthEventPill({ event }: { event: PlannerEvent }) {
  const colour = useEventColour(event);
  const progress = multiDayText(event);
  const timed = isTimedEvent(event);
  return (
    <div
      aria-label={progress ? `${event.title}, day ${event.multiDayIndex} of ${event.multiDayTotal}` : undefined}
      className={`month-event${timed ? " timed" : " all-day"}${progress ? " multi-day" : ""}`}
      style={personStyle(colour)}
      title={`${event.allDay ? "All day" : event.start} · ${event.title}`}
    >
      {progress ? <strong className="multi-day-count">{progress}</strong> : null}
      {timed ? <time className="month-event-time">{event.start.replace(":00", "").replace(" ", "")}</time> : null}
      <span>{event.title}</span>
    </div>
  );
}

function MonthView({ cursorDate, monthDays, events, onSelectDate }: {
  cursorDate: Date;
  monthDays: ReturnType<typeof monthGridFor>;
  events: PlannerEvent[];
  onSelectDate: (date: string) => void;
}) {
  const { today } = useToday();
  const monthLabel = monthFormat.format(cursorDate);
  const weeks = Array.from({ length: 6 }, (_, index) => monthDays.slice(index * 7, index * 7 + 7))
    .filter((days) => days.some((day) => day.inMonth));

  return (
    <section aria-label="Monthly calendar" className="calendar-view-panel month-view-panel">
      <div aria-label={monthLabel} className="month-calendar-grid" role="grid" style={{ "--weeks": weeks.length } as CSSProperties}>
        <div className="month-calendar month-calendar-header" role="row">
          {monthDays.slice(0, 7).map((item) => (
            <div className="month-weekday" key={item.date} role="columnheader">
              {new Intl.DateTimeFormat("en-AU", { weekday: "short" }).format(dateFromKey(item.date))}
            </div>
          ))}
        </div>
        {weeks.map((days) => (
          <div className="month-calendar month-week" key={days[0].date} role="row">
            {days.map((day) => {
              const dayEvents = events.filter((event) => event.date === day.date).sort(calendarEventOrder);
              const isToday = day.date === today;
              return (
                <button
                  aria-current={isToday ? "date" : undefined}
                  aria-label={day.label}
                  className={`month-day${day.inMonth ? "" : " outside-month"}${isToday ? " today" : ""}`}
                  key={day.date}
                  onClick={() => onSelectDate(day.date)}
                  role="gridcell"
                  type="button"
                >
                  <time dateTime={day.date}>{day.dayNumber}</time>
                  <div className="month-events">
                    {dayEvents.slice(0, 3).map((event) => <MonthEventPill event={event} key={event.id} />)}
                    {dayEvents.length > 3 ? <span className="month-more">+{dayEvents.length - 3} more</span> : null}
                  </div>
                  {dayEvents.length ? <span aria-hidden="true" className="month-dot-count">{dayEvents.length}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function relativeLabel(view: CalendarView, cursor: Date, todayKey: string, weekStart: number) {
  const today = dateFromKey(todayKey);
  if (view === "day") {
    const days = Math.round((cursor.getTime() - today.getTime()) / 86_400_000);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days === -1) return "Yesterday";
    return days > 0 ? `In ${days} days` : `${-days} days ago`;
  }
  if (view === "week") {
    const weeks = Math.round((startOfWeek(cursor, weekStart).getTime() - startOfWeek(today, weekStart).getTime()) / (7 * 86_400_000));
    if (weeks === 0) return "This week";
    if (weeks === 1) return "Next week";
    if (weeks === -1) return "Last week";
    return weeks > 0 ? `In ${weeks} weeks` : `${-weeks} weeks ago`;
  }
  const months = (cursor.getFullYear() - today.getFullYear()) * 12 + cursor.getMonth() - today.getMonth();
  if (months === 0) return "This month";
  if (months === 1) return "Next month";
  if (months === -1) return "Last month";
  return "Family schedule";
}

export function CalendarPage() {
  const location = useLocation();
  const { status: authStatus } = useAuth();
  const { household } = useHousehold();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const weekStart = household?.weekStart ?? 1;
  const [view, setView] = useState<CalendarView>("day");
  const [householdView, setHouseholdView] = useState(false);
  const [cursorDate, setCursorDate] = useState(() => {
    const requested = new URLSearchParams(location.search).get("date");
    const valid = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(Date.parse(`${requested}T00:00:00Z`));
    return dateFromKey(valid ? requested : zonedParts(new Date(), timezone).date);
  });
  // An event deep link (/calendar?date=…&event=…) opens its details once, after events load.
  const [pendingEventId, setPendingEventId] = useState(() => new URLSearchParams(location.search).get("event"));
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<PlannerEvent | null>(null);
  const todayKey = zonedParts(useNow(), timezone).date;
  const selectedDate = dateKey(cursorDate);
  const week = useMemo(() => weekFor(cursorDate, weekStart), [cursorDate, weekStart]);
  const monthDays = useMemo(() => monthGridFor(cursorDate, weekStart), [cursorDate, weekStart]);
  const range = useMemo(() => {
    if (view === "month") {
      return { min: dateFromKey(monthDays[0].date), max: addDays(dateFromKey(monthDays[monthDays.length - 1].date), 1) };
    }
    return { min: dateFromKey(week[0].date), max: addDays(dateFromKey(week[6].date), 1) };
  }, [monthDays, view, week]);
  const { events, state, error, refresh } = useGoogleCalendarEvents(
    zonedInstant(dateKey(range.min), "00:00", timezone),
    zonedInstant(dateKey(range.max), "00:00", timezone),
  );

  useEffect(() => {
    if (!pendingEventId) return;
    const match = events.find((event) => event.id === pendingEventId)
      ?? events.find((event) => event.date === selectedDate && (event.sourceId === pendingEventId || event.id.startsWith(`${pendingEventId}:`)));
    if (match) {
      // Deep links are consumed once so closing the dialog never re-opens it.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedEvent(match);
      setPendingEventId(null);
    } else if (state === "ready" && events.length) {
      setPendingEventId(null);
    } else if (state === "error" || state === "offline") {
      setPendingEventId(null);
    }
  }, [events, pendingEventId, selectedDate, state]);

  const rangeLabel = view === "day"
    ? fullDateFormat.format(cursorDate)
    : view === "week"
      ? rangeFormat.formatRange(dateFromKey(week[0].date), dateFromKey(week[6].date))
      : monthFormat.format(cursorDate);
  const showingToday = view === "day" ? selectedDate === todayKey
    : view === "week" ? week.some((day) => day.date === todayKey)
      : monthDays.some((day) => day.inMonth && day.date === todayKey);

  const move = (direction: -1 | 1) => {
    setCursorDate((current) => {
      if (view === "day") return addDays(current, direction);
      if (view === "week") return addDays(current, direction * 7);
      return new Date(current.getFullYear(), current.getMonth() + direction, 1);
    });
  };

  const selectDay = (date: string) => {
    setCursorDate(dateFromKey(date));
    setView("day");
  };

  return (
    <div className={`page calendar-page calendar-${view}-mode${view === "day" && householdView ? " calendar-household-mode" : ""}`}>
      <PageHeader
        actions={authStatus === "signedIn" ? (
          <button className="btn calendar-add-event" onClick={() => setCreatingEvent(true)} type="button">
            <Plus size={18} aria-hidden="true" />Add event
          </button>
        ) : null}
        subtitle={relativeLabel(view, cursorDate, todayKey, weekStart)}
        title="Calendar"
      />

      <div aria-label="Calendar controls" className="calendar-toolbar" role="toolbar">
        <div aria-label="Calendar date navigation" className="calendar-date-navigation" role="group">
          <button aria-label="Previous" className="icon-btn" onClick={() => move(-1)} type="button">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button className="btn btn-secondary calendar-today-button" disabled={showingToday && (view !== "day" || selectedDate === todayKey)} onClick={() => setCursorDate(dateFromKey(todayKey))} type="button">Today</button>
          <button aria-label="Next" className="icon-btn" onClick={() => move(1)} type="button">
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
        <h2 aria-live="polite" className="calendar-range-label">{rangeLabel}</h2>
        <div aria-label="Calendar view" className="segmented calendar-view-switch" role="group">
          {(["day", "week", "month"] as const).map((option) => (
            <button aria-pressed={view === option} key={option} onClick={() => setView(option)} type="button">
              {option[0].toLocaleUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {state === "loading" ? <p className="calendar-data-message">Loading Google Calendar events…</p> : null}
      {state === "error" ? <p className="calendar-data-message error">{error}</p> : null}
      {state === "offline" ? <p className="calendar-data-message">{error}</p> : null}
      {view === "day" ? (
        <DayView
          events={events}
          householdView={householdView}
          onHouseholdViewChange={setHouseholdView}
          onSelectDate={(date) => setCursorDate(dateFromKey(date))}
          onSelectEvent={setSelectedEvent}
          selectedDate={selectedDate}
          week={week}
        />
      ) : null}
      {view === "week" ? <WeekView events={events} onSelectDate={selectDay} onSelectEvent={setSelectedEvent} week={week} /> : null}
      {view === "month" ? <MonthView cursorDate={cursorDate} events={events} monthDays={monthDays} onSelectDate={selectDay} /> : null}
      {creatingEvent ? <EventEditor selectedDate={selectedDate} onClose={() => setCreatingEvent(false)} onSaved={refresh} /> : null}
      {selectedEvent ? <EventDetails event={selectedEvent} onChanged={refresh} onClose={() => setSelectedEvent(null)} /> : null}
    </div>
  );
}
