import { useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { profiles } from "../../data/fixtures";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import { useGoogleCalendarEvents } from "./calendarEvents";

type CalendarView = "day" | "week" | "month";

const START_HOUR = 0;
const END_HOUR = 24;
const HOUR_HEIGHT = 56;
const TIMELINE_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
const memberIds: ProfileId[] = ["martin", "anna", "max"];
const hourMarkers = Array.from(
  { length: END_HOUR - START_HOUR + 1 },
  (_, index) => START_HOUR + index,
);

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

function startOfWeek(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  const daysSinceMonday = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - daysSinceMonday);
  return result;
}

function weekFor(date: Date) {
  const monday = startOfWeek(date);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index);
    return {
      date: dateKey(day),
      day: new Intl.DateTimeFormat("en-AU", { weekday: "short" }).format(day),
      number: String(day.getDate()),
      label: new Intl.DateTimeFormat("en-AU", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(day),
    };
  });
}

function monthGridFor(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const gridStart = startOfWeek(first);
  return Array.from({ length: 42 }, (_, index) => {
    const day = addDays(gridStart, index);
    return {
      date: dateKey(day),
      dayNumber: day.getDate(),
      inMonth: day.getMonth() === date.getMonth(),
      label: new Intl.DateTimeFormat("en-AU", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(day),
    };
  });
}

function formatHour(hour: number) {
  const normalised = hour % 24;
  if (normalised === 0) return "12 am";
  if (normalised === 12) return "12 pm";
  return normalised > 12 ? `${normalised - 12} pm` : `${normalised} am`;
}

function timeToMinutes(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s+(am|pm)$/i);
  if (!match) return START_HOUR * 60;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toLocaleLowerCase();
  if (hour === 12) hour = 0;
  if (period === "pm") hour += 12;
  return hour * 60 + minute;
}

function eventPosition(event: PlannerEvent): CSSProperties {
  const start = timeToMinutes(event.start);
  let end = timeToMinutes(event.end);
  if (end <= start) end = END_HOUR * 60;
  const visibleStart = Math.max(start, START_HOUR * 60);
  const visibleEnd = Math.min(end, END_HOUR * 60);
  const top = ((visibleStart - START_HOUR * 60) / 60) * HOUR_HEIGHT;
  const height = Math.max(24, ((visibleEnd - visibleStart) / 60) * HOUR_HEIGHT - 4);
  return { top, height };
}

function ProfileAvatar({ id, small = false }: { id: ProfileId; small?: boolean }) {
  const profile = profiles[id];
  return (
    <span
      aria-label={profile.name}
      className={`calendar-profile-avatar${small ? " small" : ""}`}
      style={{ backgroundColor: profile.tint, color: profile.colour }}
      title={profile.name}
    >
      {profile.initial}
    </span>
  );
}

function CalendarEventBlock({ event, accentId }: { event: PlannerEvent; accentId?: ProfileId }) {
  const accent = profiles[
    event.profiles.includes("family") ? "family" : (accentId ?? event.profiles[0] ?? "family")
  ];
  const position = eventPosition(event);
  const compact = Number(position.height) < 50;

  return (
    <article
      aria-label={`${event.title}, ${event.start} to ${event.end}`}
      className={`calendar-event-block${compact ? " compact" : ""}`}
      style={{
        ...position,
        backgroundColor: accent.tint,
        borderLeftColor: accent.colour,
        color: accent.colour,
      }}
      title={event.location ? `${event.title} · ${event.location}` : event.title}
    >
      <strong>{event.title}</strong>
      <span>{event.start}</span>
    </article>
  );
}

function AllDayEvent({ event }: { event: PlannerEvent }) {
  const accent = profiles[event.profiles[0] ?? "family"];
  return (
    <span
      className="calendar-all-day-event"
      style={{ backgroundColor: accent.tint, borderLeftColor: accent.colour, color: accent.colour }}
      title={event.title}
    >
      {event.title}
    </span>
  );
}

function TimeAxis() {
  return (
    <div className="calendar-time-axis" style={{ height: TIMELINE_HEIGHT }}>
      {hourMarkers.map((hour) => (
        <span key={hour} style={{ top: (hour - START_HOUR) * HOUR_HEIGHT }}>
          {formatHour(hour)}
        </span>
      ))}
    </div>
  );
}

function TimeColumn({ children }: { children: ReactNode }) {
  return (
    <div className="calendar-time-column" style={{ height: TIMELINE_HEIGHT }}>
      {hourMarkers.map((hour) => (
        <span
          aria-hidden="true"
          className="calendar-hour-line"
          key={hour}
          style={{ top: (hour - START_HOUR) * HOUR_HEIGHT }}
        />
      ))}
      {children}
    </div>
  );
}

function DayView({ selectedDate, week, events }: {
  selectedDate: string;
  week: ReturnType<typeof weekFor>;
  events: PlannerEvent[];
}) {
  const day = week.find((candidate) => candidate.date === selectedDate) ?? week[0];
  const dayEvents = events.filter((event) => event.date === selectedDate);
  const allDayEvents = dayEvents.filter((event) => event.allDay);

  return (
    <section aria-label="Daily calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Daily schedule</p>
          <h3>{day.label}</h3>
        </div>
        <span>{dayEvents.length} {dayEvents.length === 1 ? "event" : "events"}</span>
      </div>
      <div className="calendar-canvas-scroll">
        <div className="calendar-canvas calendar-day-canvas">
          <div className="calendar-canvas-header calendar-day-columns">
            <div aria-hidden="true" />
            {memberIds.map((id) => (
              <div className="calendar-member-heading" key={id}>
                <ProfileAvatar id={id} />
                <strong>{profiles[id].name}</strong>
              </div>
            ))}
          </div>
          {allDayEvents.length ? (
            <div className="calendar-all-day-row calendar-day-columns">
              <span>All day</span>
              {memberIds.map((id) => (
                <div key={id}>
                  {allDayEvents
                    .filter((event) => event.profiles.includes(id) || event.profiles.includes("family"))
                    .map((event) => <AllDayEvent event={event} key={`${id}-${event.id}`} />)}
                </div>
              ))}
            </div>
          ) : null}
          <div className="calendar-canvas-body calendar-day-columns">
            <TimeAxis />
            {memberIds.map((id) => (
              <TimeColumn key={id}>
                {dayEvents
                  .filter((event) => !event.allDay)
                  .filter((event) => event.profiles.includes(id) || event.profiles.includes("family"))
                  .map((event) => (
                    <CalendarEventBlock accentId={id} event={event} key={`${id}-${event.id}`} />
                  ))}
              </TimeColumn>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function WeekView({ week, events }: { week: ReturnType<typeof weekFor>; events: PlannerEvent[] }) {
  const weekEvents = events.filter((event) => week.some((day) => day.date === event.date));
  const allDayEvents = weekEvents.filter((event) => event.allDay);
  const weekLabel = `${week[0].number}–${new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateFromKey(week[6].date))}`;

  return (
    <section aria-label="Weekly calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Combined week</p>
          <h3>{weekLabel}</h3>
        </div>
        <span>{weekEvents.length} {weekEvents.length === 1 ? "event" : "events"}</span>
      </div>
      <div className="calendar-canvas-scroll">
        <div className="calendar-canvas calendar-week-canvas">
          <div className="calendar-canvas-header calendar-week-columns">
            <div aria-hidden="true" />
            {week.map((day) => (
              <div className="calendar-week-heading" key={day.date}>
                <span>{day.day}</span>
                <strong>{day.number}</strong>
              </div>
            ))}
          </div>
          {allDayEvents.length ? (
            <div className="calendar-all-day-row calendar-week-columns">
              <span>All day</span>
              {week.map((day) => (
                <div key={day.date}>
                  {allDayEvents
                    .filter((event) => event.date === day.date)
                    .map((event) => <AllDayEvent event={event} key={event.id} />)}
                </div>
              ))}
            </div>
          ) : null}
          <div className="calendar-canvas-body calendar-week-columns">
            <TimeAxis />
            {week.map((day) => (
              <TimeColumn key={day.date}>
                {weekEvents
                  .filter((event) => !event.allDay && event.date === day.date)
                  .map((event) => <CalendarEventBlock event={event} key={event.id} />)}
              </TimeColumn>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function MonthView({ cursorDate, monthDays, events, onSelectDate }: {
  cursorDate: Date;
  monthDays: ReturnType<typeof monthGridFor>;
  events: PlannerEvent[];
  onSelectDate: (date: string) => void;
}) {
  const today = dateKey(new Date());
  const monthLabel = new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" }).format(
    cursorDate,
  );

  return (
    <section aria-label="Monthly calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Month</p>
          <h3>{monthLabel}</h3>
        </div>
      </div>
      <div className="month-calendar-scroll">
        <div aria-label={monthLabel} className="month-calendar" role="grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div className="month-weekday" key={day} role="columnheader">{day}</div>
          ))}
          {monthDays.map((day) => {
            const dayEvents = events.filter((event) => event.date === day.date);
            return (
              <button
                aria-label={day.label}
                className={`month-day${day.inMonth ? "" : " outside-month"}${
                  day.date === today ? " selected-day" : ""
                }`}
                key={day.date}
                onClick={() => onSelectDate(day.date)}
                role="gridcell"
                type="button"
              >
                <time dateTime={day.date}>{day.dayNumber}</time>
                <div className="month-events">
                  {dayEvents.slice(0, 3).map((event) => {
                    const accent = profiles[event.profiles[0] ?? "family"];
                    return (
                      <div
                        className="month-event"
                        key={event.id}
                        style={{ borderLeftColor: accent.colour }}
                        title={`${event.allDay ? "All day" : event.start} · ${event.title}`}
                      >
                        {event.title}
                      </div>
                    );
                  })}
                  {dayEvents.length > 3 ? <span>+{dayEvents.length - 3} more</span> : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function CalendarPage() {
  const [view, setView] = useState<CalendarView>("day");
  const [cursorDate, setCursorDate] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const selectedDate = dateKey(cursorDate);
  const week = useMemo(() => weekFor(cursorDate), [cursorDate]);
  const monthDays = useMemo(() => monthGridFor(cursorDate), [cursorDate]);
  const range = useMemo(() => {
    if (view === "month") {
      return {
        min: dateFromKey(monthDays[0].date),
        max: addDays(dateFromKey(monthDays[monthDays.length - 1].date), 1),
      };
    }
    return { min: dateFromKey(week[0].date), max: addDays(dateFromKey(week[6].date), 1) };
  }, [monthDays, view, week]);
  const { events, state, error } = useGoogleCalendarEvents(range.min, range.max);

  const move = (direction: -1 | 1) => {
    setCursorDate((current) => {
      if (view === "day") return addDays(current, direction);
      if (view === "week") return addDays(current, direction * 7);
      return new Date(current.getFullYear(), current.getMonth() + direction, 1);
    });
  };

  const goToToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    setCursorDate(today);
  };

  return (
    <div className="focused-page calendar-page">
      <div className="calendar-page-heading">
        <div>
          <p className="section-eyebrow">Family schedule</p>
          <h2>Calendar</h2>
        </div>
        <div className="calendar-heading-actions">
          <div aria-label="Calendar date navigation" className="calendar-date-navigation" role="group">
            <button aria-label="Previous" onClick={() => move(-1)} type="button">
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button onClick={goToToday} type="button">Today</button>
            <button aria-label="Next" onClick={() => move(1)} type="button">
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
          <div aria-label="Calendar view" className="calendar-view-switch" role="group">
            {(["day", "week", "month"] as const).map((option) => (
              <button
                aria-pressed={view === option}
                className={view === option ? "selected" : undefined}
                key={option}
                onClick={() => setView(option)}
                type="button"
              >
                {option[0].toLocaleUpperCase() + option.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === "day" ? (
        <div aria-label="Select day" className="week-strip" role="group">
          {week.map((day) => (
            <button
              aria-pressed={selectedDate === day.date}
              className={selectedDate === day.date ? "selected" : undefined}
              key={day.date}
              onClick={() => setCursorDate(dateFromKey(day.date))}
              type="button"
            >
              <span>{day.day}</span>
              <strong>{day.number}</strong>
            </button>
          ))}
        </div>
      ) : null}

      {state === "loading" ? <p className="calendar-data-message">Loading Google Calendar events…</p> : null}
      {state === "error" ? <p className="calendar-data-message error">{error}</p> : null}
      {view === "day" ? <DayView events={events} selectedDate={selectedDate} week={week} /> : null}
      {view === "week" ? <WeekView events={events} week={week} /> : null}
      {view === "month" ? (
        <MonthView
          cursorDate={cursorDate}
          events={events}
          monthDays={monthDays}
          onSelectDate={(date) => {
            setCursorDate(dateFromKey(date));
            setView("day");
          }}
        />
      ) : null}
    </div>
  );
}
