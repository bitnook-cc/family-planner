import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { calendarEvents, profiles } from "../../data/fixtures";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";

type CalendarView = "day" | "week" | "month";

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 64;
const TIMELINE_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
const memberIds: ProfileId[] = ["martin", "anna", "max"];
const week = [
  { date: "2026-08-17", day: "Mon", number: "17", label: "Monday, 17 August" },
  { date: "2026-08-18", day: "Tue", number: "18", label: "Tuesday, 18 August" },
  { date: "2026-08-19", day: "Wed", number: "19", label: "Wednesday, 19 August" },
  { date: "2026-08-20", day: "Thu", number: "20", label: "Thursday, 20 August" },
  { date: "2026-08-21", day: "Fri", number: "21", label: "Friday, 21 August" },
  { date: "2026-08-22", day: "Sat", number: "22", label: "Saturday, 22 August" },
  { date: "2026-08-23", day: "Sun", number: "23", label: "Sunday, 23 August" },
];

const hourMarkers = Array.from(
  { length: END_HOUR - START_HOUR + 1 },
  (_, index) => START_HOUR + index,
);

function formatHour(hour: number) {
  if (hour === 12) return "12 pm";
  return hour > 12 ? `${hour - 12} pm` : `${hour} am`;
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
  const visibleStart = Math.max(timeToMinutes(event.start), START_HOUR * 60);
  const visibleEnd = Math.min(timeToMinutes(event.end), END_HOUR * 60);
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

function CalendarEventBlock({
  event,
  accentId,
}: {
  event: PlannerEvent;
  accentId?: ProfileId;
}) {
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
    >
      <strong>{event.title}</strong>
      <span>{event.start}</span>
    </article>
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

function DayView({ selectedDate }: { selectedDate: string }) {
  const day = week.find((candidate) => candidate.date === selectedDate) ?? week[0];
  const dayEvents = calendarEvents.filter((event) => event.date === selectedDate);

  return (
    <section aria-label="Daily calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Daily schedule</p>
          <h3>{day.label}</h3>
        </div>
        <span>{dayEvents.length} events</span>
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
          <div className="calendar-canvas-body calendar-day-columns">
            <TimeAxis />
            {memberIds.map((id) => (
              <TimeColumn key={id}>
                {dayEvents
                  .filter(
                    (event) => event.profiles.includes(id) || event.profiles.includes("family"),
                  )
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

function WeekView() {
  return (
    <section aria-label="Weekly calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Combined week</p>
          <h3>17–23 August</h3>
        </div>
        <span>{calendarEvents.length} events</span>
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
          <div className="calendar-canvas-body calendar-week-columns">
            <TimeAxis />
            {week.map((day) => (
              <TimeColumn key={day.date}>
                {calendarEvents
                  .filter((event) => event.date === day.date)
                  .map((event) => (
                    <CalendarEventBlock event={event} key={event.id} />
                  ))}
              </TimeColumn>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function getMonthDays() {
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 6, 27 + index));
    return {
      date: date.toISOString().slice(0, 10),
      dayNumber: date.getUTCDate(),
      inMonth: date.getUTCMonth() === 7,
      label: date.toLocaleDateString("en-AU", {
        timeZone: "UTC",
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    };
  });
}

const monthDays = getMonthDays();

function MonthView() {
  return (
    <section aria-label="Monthly calendar" className="calendar-view-panel">
      <div className="calendar-view-summary">
        <div>
          <p className="section-eyebrow">Month</p>
          <h3>August 2026</h3>
        </div>
      </div>
      <div className="month-calendar-scroll">
        <div aria-label="August 2026" className="month-calendar" role="grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div className="month-weekday" key={day} role="columnheader">
              {day}
            </div>
          ))}
          {monthDays.map((day) => {
            const dayEvents = calendarEvents.filter((event) => event.date === day.date);
            return (
              <div
                aria-label={day.label}
                className={`month-day${day.inMonth ? "" : " outside-month"}${
                  day.date === "2026-08-17" ? " selected-day" : ""
                }`}
                key={day.date}
                role="gridcell"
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
                        title={`${event.start} · ${event.title}`}
                      >
                        {event.title}
                      </div>
                    );
                  })}
                  {dayEvents.length > 3 ? <span>+{dayEvents.length - 3} more</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function CalendarPage() {
  const [view, setView] = useState<CalendarView>("day");
  const [selectedDate, setSelectedDate] = useState(week[0].date);

  return (
    <div className="focused-page calendar-page">
      <div className="calendar-page-heading">
        <div>
          <p className="section-eyebrow">Family schedule</p>
          <h2>Calendar</h2>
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

      {view === "day" ? (
        <div aria-label="Select day" className="week-strip" role="group">
          {week.map((day) => (
            <button
              aria-pressed={selectedDate === day.date}
              className={selectedDate === day.date ? "selected" : undefined}
              key={day.date}
              onClick={() => setSelectedDate(day.date)}
              type="button"
            >
              <span>{day.day}</span>
              <strong>{day.number}</strong>
            </button>
          ))}
        </div>
      ) : null}

      {view === "day" ? <DayView selectedDate={selectedDate} /> : null}
      {view === "week" ? <WeekView /> : null}
      {view === "month" ? <MonthView /> : null}
    </div>
  );
}
