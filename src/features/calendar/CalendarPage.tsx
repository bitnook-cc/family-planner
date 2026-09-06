import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import { invokeCalendar, setGoogleCalendarEventColour } from "../../integrations/googleCalendar";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { EventEditor } from "./EventEditor";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, tintForColour, usePlannerProfiles } from "../household/profilePresentation";
import { useGoogleCalendarEvents } from "./calendarEvents";
import { eventLanes } from "./eventLanes";
import { useNow, zonedInstant, zonedParts } from "../../lib/time";
import { useLocation } from "react-router-dom";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useDialog } from "../../lib/useDialog";

type CalendarView = "day" | "week" | "month";

const START_HOUR = 0;
const END_HOUR = 24;
const HOUR_HEIGHT = 56;
const TIMELINE_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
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

function startOfWeek(date: Date, weekStart = 1) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  const daysSinceMonday = (result.getDay() - weekStart + 7) % 7;
  result.setDate(result.getDate() - daysSinceMonday);
  return result;
}

function weekFor(date: Date, weekStart = 1) {
  const monday = startOfWeek(date, weekStart);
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

function monthGridFor(date: Date, weekStart = 1) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const gridStart = startOfWeek(first, weekStart);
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

function isMultiDayEvent(event: PlannerEvent) {
  return (event.multiDayTotal ?? 1) > 1;
}

function multiDayText(event: PlannerEvent) {
  return isMultiDayEvent(event) ? `${event.multiDayIndex}/${event.multiDayTotal}` : null;
}

function calendarEventOrder(left: PlannerEvent, right: PlannerEvent) {
  if (isMultiDayEvent(left) !== isMultiDayEvent(right)) return isMultiDayEvent(left) ? -1 : 1;
  if (Boolean(left.allDay) !== Boolean(right.allDay)) return left.allDay ? -1 : 1;
  return timeToMinutes(left.start) - timeToMinutes(right.start) || left.title.localeCompare(right.title);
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
  const { byId } = usePlannerProfiles();
  const profile = profileOrHousehold(byId, id);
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

function CalendarEventBlock({ event, accentId, onSelect, lane }: { event: PlannerEvent; accentId?: ProfileId; onSelect?: (event: PlannerEvent) => void; lane?: { lane: number; count: number } }) {
  const { byId } = usePlannerProfiles();
  const accent = profileOrHousehold(
    byId,
    event.profiles.includes("family") ? "family" : (accentId ?? event.profiles[0]),
  );
  const position = eventPosition(event);
  const compact = Number(position.height) < 50;
  const colour = event.colour ?? accent.colour;

  return (
    <button
      aria-label={`${event.title}, ${event.start} to ${event.end}`}
      className={`calendar-event-block${compact ? " compact" : ""}`}
      onClick={() => onSelect?.(event)}
      style={{
        ...position,
        ...(lane ? { left: `calc(${lane.lane * 100 / lane.count}% + 3px)`, right: `calc(${100 - (lane.lane + 1) * 100 / lane.count}% + 3px)` } : {}),
        backgroundColor: event.colour ? tintForColour(event.colour) : accent.tint,
        borderLeftColor: colour,
        color: colour,
      }}
      title={event.location ? `${event.title} · ${event.location}` : event.title}
      type="button"
    >
      <strong>{event.title}</strong>
      <span>{event.start}</span>
    </button>
  );
}

function AllDayEvent({ event, onSelect }: { event: PlannerEvent; onSelect?: (event: PlannerEvent) => void }) {
  const { byId } = usePlannerProfiles();
  const accent = profileOrHousehold(byId, event.profiles[0]);
  const colour = event.colour ?? accent.colour;
  const progress = multiDayText(event);
  return (
    <button
      aria-label={progress ? `${event.title}, day ${event.multiDayIndex} of ${event.multiDayTotal}` : event.title}
      className="calendar-all-day-event"
      onClick={() => onSelect?.(event)}
      style={{ backgroundColor: event.colour ? tintForColour(event.colour) : accent.tint, borderLeftColor: colour, color: colour }}
      title={event.title}
      type="button"
    >
      <span>{event.title}</span>
      {progress ? <strong className="multi-day-count">{progress}</strong> : null}
    </button>
  );
}

function TimeAxis({ showCurrentTime = false }: { showCurrentTime?: boolean }) {
  const { household } = useHousehold();
  const now = useNow();
  const [hour, minute] = zonedParts(now, household?.timezone ?? "Australia/Sydney").time.split(":").map(Number);
  const currentTimeTop = ((hour * 60 + minute) / 60) * HOUR_HEIGHT;

  return (
    <div className="calendar-time-axis" style={{ height: TIMELINE_HEIGHT }}>
      {hourMarkers.map((hour) => (
        <span key={hour} style={{ top: (hour - START_HOUR) * HOUR_HEIGHT }}>
          {formatHour(hour)}
        </span>
      ))}
      {showCurrentTime ? (
        <div
          aria-hidden="true"
          className="calendar-current-time-anchor"
          data-calendar-current-time
          style={{ top: currentTimeTop }}
        />
      ) : null}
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

function isHouseholdEvent(event: PlannerEvent) {
  return event.profiles.length === 0 || event.profiles.includes("family");
}

function eventBelongsInDayColumn(event: PlannerEvent, columnId: ProfileId, householdView = false) {
  if (householdView) return true;
  return columnId === "family"
    ? isHouseholdEvent(event)
    : !isHouseholdEvent(event) && event.profiles.includes(columnId);
}

function DayView({ selectedDate, week, events, householdView, onHouseholdViewChange, onSelectEvent }: {
  selectedDate: string;
  week: ReturnType<typeof weekFor>;
  events: PlannerEvent[];
  householdView: boolean;
  onHouseholdViewChange: (enabled: boolean) => void;
  onSelectEvent?: (event: PlannerEvent) => void;
}) {
  const { members, byId } = usePlannerProfiles();
  const { household } = useHousehold();
  const today = zonedParts(useNow(), household?.timezone ?? "Australia/Sydney").date;
  const memberIds = members.map((profile) => profile.id);
  const day = week.find((candidate) => candidate.date === selectedDate) ?? week[0];
  const dayEvents = events.filter((event) => event.date === selectedDate);
  const columnIds: ProfileId[] = householdView
    ? ["family"]
    : [...(dayEvents.some(isHouseholdEvent) ? ["family"] : []), ...memberIds];
  const columnStyle: CSSProperties = {
    gridTemplateColumns: columnIds.length
      ? `64px repeat(${columnIds.length}, minmax(172px, 1fr))`
      : "64px",
  };
  const topEvents = dayEvents
    .filter((event) => event.allDay || isMultiDayEvent(event))
    .sort(calendarEventOrder);
  const isToday = selectedDate === today;

  return (
    <section aria-label="Daily calendar" className={`calendar-view-panel${householdView ? " household-view" : ""}`}>
      <div className="calendar-sticky-view-header">
        <div className="calendar-view-summary">
          <div>
            <p className="section-eyebrow">Daily schedule</p>
            <h3>{day.label}</h3>
          </div>
          <div className="calendar-day-summary-meta">
            <div className="calendar-day-view-options">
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
            </div>
            <span className="calendar-event-count">{dayEvents.length} {dayEvents.length === 1 ? "event" : "events"}</span>
          </div>
        </div>
        <div className="calendar-header-scroll">
          <div className="calendar-canvas calendar-day-canvas">
            <div className="calendar-canvas-header calendar-day-columns" style={columnStyle}>
              <div aria-hidden="true" />
              {columnIds.map((id) => (
                <div className="calendar-member-heading" key={id}>
                  <ProfileAvatar id={id} />
                  <strong>{profileOrHousehold(byId, id).name}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="calendar-canvas-scroll">
        <div className="calendar-canvas calendar-day-canvas">
          {topEvents.length ? (
            <div className="calendar-all-day-row calendar-day-columns" style={columnStyle}>
              <span title="All-day and multi-day events">All day +</span>
              {columnIds.map((id) => (
                <div key={id}>
                  {topEvents
                    .filter((event) => eventBelongsInDayColumn(event, id, householdView))
                    .map((event) => <AllDayEvent event={event} key={`${id}-${event.id}`} onSelect={onSelectEvent} />)}
                </div>
              ))}
            </div>
          ) : null}
          <div className="calendar-canvas-body calendar-day-columns" style={columnStyle}>
            <TimeAxis showCurrentTime={isToday} />
            {columnIds.map((id) => (
              <TimeColumn key={id}>
                {dayEvents
                  .filter((event) => !event.allDay && !isMultiDayEvent(event))
                  .filter((event) => eventBelongsInDayColumn(event, id, householdView))
                  .map((event) => (
                    <CalendarEventBlock
                      accentId={householdView ? event.profiles[0] : id}
                      event={event}
                      lane={eventLanes(dayEvents.filter((item) => !item.allDay && !isMultiDayEvent(item) && eventBelongsInDayColumn(item, id, householdView))).get(event.id)}
                      key={`${id}-${event.id}`}
                      onSelect={onSelectEvent}
                    />
                  ))}
              </TimeColumn>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function WeekView({ week, events, onSelectEvent }: { week: ReturnType<typeof weekFor>; events: PlannerEvent[]; onSelectEvent?: (event: PlannerEvent) => void }) {
  const { household } = useHousehold();
  const today = zonedParts(useNow(), household?.timezone ?? "Australia/Sydney").date;
  const weekEvents = events.filter((event) => week.some((day) => day.date === event.date));
  const topEvents = weekEvents
    .filter((event) => event.allDay || isMultiDayEvent(event))
    .sort(calendarEventOrder);
  const eventCount = new Set(weekEvents.map((event) => `${event.sourceEvent?.calendarId ?? ""}:${event.sourceId ?? event.id}`)).size;
  const weekLabel = `${week[0].number}–${new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateFromKey(week[6].date))}`;
  const includesToday = week.some((day) => day.date === today);

  return (
    <section aria-label="Weekly calendar" className="calendar-view-panel">
      <div className="calendar-sticky-view-header">
        <div className="calendar-view-summary">
          <div>
            <p className="section-eyebrow">Combined week</p>
            <h3>{weekLabel}</h3>
          </div>
          <span>{eventCount} {eventCount === 1 ? "event" : "events"}</span>
        </div>
        <div className="calendar-header-scroll">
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
          </div>
        </div>
      </div>
      <div className="calendar-canvas-scroll">
        <div className="calendar-canvas calendar-week-canvas">
          {topEvents.length ? (
            <div className="calendar-all-day-row calendar-week-columns">
              <span title="All-day and multi-day events">All day +</span>
              {week.map((day) => (
                <div key={day.date}>
                  {topEvents
                    .filter((event) => event.date === day.date)
                    .map((event) => <AllDayEvent event={event} key={event.id} onSelect={onSelectEvent} />)}
                </div>
              ))}
            </div>
          ) : null}
          <div className="calendar-canvas-body calendar-week-columns">
            <TimeAxis showCurrentTime={includesToday} />
            {week.map((day) => (
              <TimeColumn key={day.date}>
                {weekEvents
                  .filter((event) => !event.allDay && !isMultiDayEvent(event) && event.date === day.date)
                  .map((event) => <CalendarEventBlock event={event} lane={eventLanes(weekEvents.filter((item) => !item.allDay && !isMultiDayEvent(item) && item.date === day.date)).get(event.id)} key={event.id} onSelect={onSelectEvent} />)}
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
  const { byId } = usePlannerProfiles();
  const { household } = useHousehold();
  const today = zonedParts(useNow(), household?.timezone ?? "Australia/Sydney").date;
  const monthLabel = new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" }).format(
    cursorDate,
  );

  return (
    <section aria-label="Monthly calendar" className="calendar-view-panel">
      <div aria-label={monthLabel} className="month-calendar-grid" role="grid">
        <div className="calendar-sticky-view-header">
          <div className="calendar-view-summary">
            <div>
              <p className="section-eyebrow">Month</p>
              <h3>{monthLabel}</h3>
            </div>
          </div>
          <div className="calendar-header-scroll">
            <div className="month-calendar month-calendar-header" role="row">
              {monthDays.slice(0, 7).map((item) => new Intl.DateTimeFormat("en-AU", { weekday: "short" }).format(dateFromKey(item.date))).map((day) => (
                <div className="month-weekday" key={day} role="columnheader">{day}</div>
              ))}
            </div>
          </div>
        </div>
        <div className="month-calendar-scroll">
          <div className="month-calendar">
            {monthDays.map((day) => {
            const dayEvents = events
              .filter((event) => event.date === day.date)
              .sort(calendarEventOrder);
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
                    const accent = profileOrHousehold(byId, event.profiles[0]);
                    const progress = multiDayText(event);
                    return (
                      <div
                        aria-label={progress ? `${event.title}, day ${event.multiDayIndex} of ${event.multiDayTotal}` : undefined}
                        className={`month-event${progress ? " multi-day" : ""}`}
                        key={event.id}
                        style={{ borderLeftColor: event.colour ?? accent.colour }}
                        title={`${event.allDay ? "All day" : event.start} · ${event.title}`}
                      >
                        {progress ? <strong className="multi-day-count">{progress}</strong> : null}
                        <span>{event.title}</span>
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
      </div>
    </section>
  );
}

function EventColourDialog({ event, onClose, onSaved }: {
  event: PlannerEvent;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { household, profiles } = useHousehold();
  const [editing, setEditing] = useState<GoogleCalendarEvent | null>(null);
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialog(onClose, saving, !editing);
  const [error, setError] = useState<string | null>(null);
  const colours = [...new Set([...profiles.map((profile) => profile.colour), "#8a6929", "#a44735"])]
    .slice(0, 8);

  const save = (colour: string | null) => {
    if (!household) return;
    setSaving(true);
    setError(null);
    void setGoogleCalendarEventColour(household.id, event.sourceId ?? event.id, colour, event.sourceEvent?.calendarId)
      .then(() => {
        onSaved();
        onClose();
      })
      .catch(() => setError("The local colour override could not be saved."))
      .finally(() => setSaving(false));
  };

  async function edit(scope: "instance" | "series") {
    if (!household || !event.sourceEvent) return;
    setSaving(true); setError(null);
    try {
      const result = await invokeCalendar<{ event: GoogleCalendarEvent }>("getEvent", { householdId: household.id, calendarId: event.sourceEvent.calendarId, eventId: event.sourceId, scope });
      setEditing({ ...event.sourceEvent, ...result.event, recurringEventId: result.event.recurringEventId, recurrence: result.event.recurrence });
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Event could not be loaded."); }
    finally { setSaving(false); }
  }
  async function remove(scope: "instance" | "series") {
    if (!household || !event.sourceEvent || !window.confirm(scope === "series" ? "Delete the entire series in Google Calendar? Existing guests will be notified." : "Delete this event in Google Calendar? Existing guests will be notified.")) return;
    setSaving(true); setError(null);
    try {
      const result = await invokeCalendar<{ event: GoogleCalendarEvent }>("getEvent", { householdId: household.id, calendarId: event.sourceEvent.calendarId, eventId: event.sourceId, scope });
      await invokeCalendar("deleteEvent", { householdId: household.id, calendarId: event.sourceEvent.calendarId, eventId: result.event.id, etag: result.event.etag });
      onSaved(); onClose();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Event could not be deleted."); }
    finally { setSaving(false); }
  }
  if (editing) return <EventEditor selectedDate={event.date} event={editing} onClose={onClose} onSaved={onSaved} />;
  const writable = ["writer", "owner"].includes(event.sourceEvent?.accessRole ?? "");
  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label="Event display options" aria-modal="true" className="event-dialog event-colour-dialog" role="dialog">
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Calendar event</p><h3>{event.title}</h3></div>
          <button aria-label="Close event options" onClick={onClose} type="button"><X size={19} aria-hidden="true" /></button>
        </div>
        <p>Choose a colour used only in Homebase. The Google Calendar event itself is unchanged.</p>
        <p>{event.sourceEvent?.calendarSummary} · {event.date} · {event.start} {event.end ? `– ${event.end}` : ""}</p>
        {event.location ? <p>{event.location}</p> : null}
        {event.sourceEvent?.description ? <p className="event-description">{event.sourceEvent.description}</p> : null}
        {event.sourceEvent?.attendees?.map((guest) => <p key={guest.email}>{guest.displayName ?? guest.email} · {guest.responseStatus}</p>)}
        {event.sourceEvent?.hangoutLink ? <a href={event.sourceEvent.hangoutLink} target="_blank" rel="noreferrer">Join meeting</a> : null}
        {writable ? <div className="event-dialog-actions">
          <button disabled={saving || !navigator.onLine} onClick={() => void edit("instance")} type="button">{event.sourceEvent?.recurringEventId ? "Edit this occurrence" : "Edit event"}</button>
          <button className="danger-button" disabled={saving || !navigator.onLine} onClick={() => void remove("instance")} type="button">Delete event</button>
          {event.sourceEvent?.recurringEventId ? <><button disabled={saving} onClick={() => void edit("series")} type="button">Edit entire series</button><button className="danger-button" disabled={saving} onClick={() => void remove("series")} type="button">Delete entire series</button></> : null}
        </div> : <p>This calendar is read-only. Display colours can still be changed.</p>}
        <div className="event-colour-options">
          {colours.map((colour) => (
            <button
              aria-label={`Use colour ${colour}`}
              disabled={saving}
              key={colour}
              onClick={() => save(colour)}
              style={{ backgroundColor: colour }}
              type="button"
            />
          ))}
        </div>
        {error ? <p className="settings-error" role="alert">{error}</p> : null}
        <div className="event-dialog-actions">
          <button className="secondary-button" disabled={saving || !event.colour} onClick={() => save(null)} type="button">Use assigned profile colour</button>
          {event.htmlLink ? <a href={event.htmlLink} rel="noreferrer" target="_blank">Open in Google Calendar</a> : null}
        </div>
      </section>
    </ModalBackdrop>
  );
}


export function CalendarPage() {
  const location = useLocation();
  const { status: authStatus } = useAuth();
  const { household } = useHousehold();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const hasPositionedTimeline = useRef(false);
  const [view, setView] = useState<CalendarView>("day");
  const [householdView, setHouseholdView] = useState(false);
  const [cursorDate, setCursorDate] = useState(() => {
    const requested = new URLSearchParams(location.search).get("date");
    const valid = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && Number.isFinite(Date.parse(`${requested}T00:00:00Z`));
    const today = dateFromKey(valid ? requested : zonedParts(new Date(), timezone).date);
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<PlannerEvent | null>(null);
  const selectedDate = dateKey(cursorDate);
  const week = useMemo(() => weekFor(cursorDate, household?.weekStart ?? 1), [cursorDate, household?.weekStart]);
  const monthDays = useMemo(() => monthGridFor(cursorDate, household?.weekStart ?? 1), [cursorDate, household?.weekStart]);
  const range = useMemo(() => {
    if (view === "month") {
      return {
        min: dateFromKey(monthDays[0].date),
        max: addDays(dateFromKey(monthDays[monthDays.length - 1].date), 1),
      };
    }
    return { min: dateFromKey(week[0].date), max: addDays(dateFromKey(week[6].date), 1) };
  }, [monthDays, view, week]);
  const { events, state, error, refresh } = useGoogleCalendarEvents(
    zonedInstant(dateKey(range.min), "00:00", timezone),
    zonedInstant(dateKey(range.max), "00:00", timezone),
  );

  useEffect(() => {
    if (hasPositionedTimeline.current || (view !== "day" && view !== "week")) return;

    const anchor = document.querySelector<HTMLElement>("[data-calendar-current-time]");
    if (!anchor) return;

    hasPositionedTimeline.current = true;
    if (typeof anchor.scrollIntoView === "function") {
      anchor.scrollIntoView({ block: "center" });
    }
  }, [view]);

  const move = (direction: -1 | 1) => {
    setCursorDate((current) => {
      if (view === "day") return addDays(current, direction);
      if (view === "week") return addDays(current, direction * 7);
      return new Date(current.getFullYear(), current.getMonth() + direction, 1);
    });
  };

  const goToToday = () => {
    const today = dateFromKey(zonedParts(new Date(), timezone).date);
    today.setHours(0, 0, 0, 0);
    setCursorDate(today);
  };

  return (
    <div className={`focused-page calendar-page${view === "day" && householdView ? " calendar-household-mode" : ""}`}>
      <div className="calendar-page-heading">
        <div>
          <p className="section-eyebrow">Family schedule</p>
          <h2>Calendar</h2>
        </div>
        {authStatus === "signedIn" ? (
          <div className="calendar-heading-actions">
            <button className="calendar-add-event" onClick={() => setCreatingEvent(true)} type="button">
              <Plus size={18} aria-hidden="true" />Add event
            </button>
          </div>
        ) : null}
      </div>

      <div aria-label="Calendar controls" className="calendar-sticky-controls" role="toolbar">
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

      {view === "day" ? (
        <div className="day-view-navigation">
          <div aria-label="Day picker" className="day-picker-scroll" role="region" tabIndex={0}>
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
          </div>
        </div>
      ) : null}

      {state === "loading" ? <p className="calendar-data-message">Loading Google Calendar events…</p> : null}
      {state === "error" ? <p className="calendar-data-message error">{error}</p> : null}
      {state === "offline" ? <p className="calendar-data-message">{error}</p> : null}
      {view === "day" ? <DayView events={events} householdView={householdView} onHouseholdViewChange={setHouseholdView} selectedDate={selectedDate} week={week} onSelectEvent={authStatus === "signedIn" ? setSelectedEvent : undefined} /> : null}
      {view === "week" ? <WeekView events={events} week={week} onSelectEvent={authStatus === "signedIn" ? setSelectedEvent : undefined} /> : null}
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
      {creatingEvent ? <EventEditor selectedDate={selectedDate} onClose={() => setCreatingEvent(false)} onSaved={refresh} /> : null}
      {selectedEvent ? <EventColourDialog event={selectedEvent} onClose={() => setSelectedEvent(null)} onSaved={refresh} /> : null}
    </div>
  );
}
