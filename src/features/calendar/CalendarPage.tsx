import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import type { PlannerEvent, ProfileId } from "../../data/fixtures";
import { createGoogleCalendarEvent, setGoogleCalendarEventColour } from "../../integrations/googleCalendar";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, tintForColour, usePlannerProfiles } from "../household/profilePresentation";
import { GooglePlaceTypeahead } from "../places/GooglePlaceTypeahead";
import { useGoogleCalendarEvents } from "./calendarEvents";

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

function isMultiDayEvent(event: PlannerEvent) {
  return (event.multiDayTotal ?? 1) > 1;
}

function multiDayText(event: PlannerEvent) {
  return isMultiDayEvent(event) ? `${event.multiDayIndex}/${event.multiDayTotal}` : null;
}

function calendarEventOrder(left: PlannerEvent, right: PlannerEvent) {
  if (isMultiDayEvent(left) !== isMultiDayEvent(right)) return isMultiDayEvent(left) ? -1 : 1;
  if (Boolean(left.allDay) !== Boolean(right.allDay)) return left.allDay ? -1 : 1;
  return left.start.localeCompare(right.start) || left.title.localeCompare(right.title);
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

function CalendarEventBlock({ event, accentId, onSelect }: { event: PlannerEvent; accentId?: ProfileId; onSelect?: (event: PlannerEvent) => void }) {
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
  const now = new Date();
  const currentTimeTop = ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_HEIGHT;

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
  const isToday = selectedDate === dateKey(new Date());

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
  const weekEvents = events.filter((event) => week.some((day) => day.date === event.date));
  const topEvents = weekEvents
    .filter((event) => event.allDay || isMultiDayEvent(event))
    .sort(calendarEventOrder);
  const eventCount = new Set(weekEvents.map((event) => event.sourceId ?? event.id)).size;
  const weekLabel = `${week[0].number}–${new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateFromKey(week[6].date))}`;
  const includesToday = week.some((day) => day.date === dateKey(new Date()));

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
                  .map((event) => <CalendarEventBlock event={event} key={event.id} onSelect={onSelectEvent} />)}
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
  const today = dateKey(new Date());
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
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colours = [...new Set([...profiles.map((profile) => profile.colour), "#8a6929", "#a44735"])]
    .slice(0, 8);

  const save = (colour: string | null) => {
    if (!household) return;
    setSaving(true);
    setError(null);
    void setGoogleCalendarEventColour(household.id, event.sourceId ?? event.id, colour)
      .then(() => {
        onSaved();
        onClose();
      })
      .catch(() => setError("The local colour override could not be saved."))
      .finally(() => setSaving(false));
  };

  return (
    <div className="event-dialog-backdrop" role="presentation">
      <section aria-label="Event display options" aria-modal="true" className="event-dialog event-colour-dialog" role="dialog">
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Homebase colour</p><h3>{event.title}</h3></div>
          <button aria-label="Close event options" onClick={onClose} type="button"><X size={19} aria-hidden="true" /></button>
        </div>
        <p>Choose a colour used only in Homebase. The Google Calendar event itself is unchanged.</p>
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
    </div>
  );
}

function CreateEventDialog({
  selectedDate,
  onClose,
  onCreated,
}: {
  selectedDate: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { household, profiles } = useHousehold();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(selectedDate);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [location, setLocation] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [profileIds, setProfileIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="event-dialog-backdrop" role="presentation">
      <section aria-label="Create calendar event" aria-modal="true" className="event-dialog" role="dialog">
        <div className="event-dialog-heading">
          <div><p className="section-eyebrow">Google Calendar</p><h3>Add event</h3></div>
          <button aria-label="Close event form" onClick={onClose} type="button"><X size={19} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!household) return;
          setSaving(true);
          setError(null);
          const start = allDay ? date : new Date(`${date}T${startTime}`).toISOString();
          const end = allDay
            ? dateKey(addDays(dateFromKey(date), 1))
            : new Date(`${date}T${endTime}`).toISOString();
          void createGoogleCalendarEvent(household.id, {
            summary: title.trim(),
            location: location.trim() || undefined,
            profileIds,
            allDay,
            start,
            end,
          }).then(() => {
            onCreated();
            onClose();
          }).catch(() => setError("The event could not be added to Google Calendar.")).finally(() => setSaving(false));
        }}>
          <label><span>Title</span><input autoFocus maxLength={200} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label><span>Date</span><input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label className="event-all-day"><input checked={allDay} onChange={(event) => setAllDay(event.target.checked)} type="checkbox" /><span>All day</span></label>
          {!allDay ? <div className="event-time-fields">
            <label><span>Starts</span><input required type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label>
            <label><span>Ends</span><input required type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></label>
          </div> : null}
          <GooglePlaceTypeahead
            householdId={household?.id ?? ""}
            id="event-location"
            label="Location (optional)"
            onChange={setLocation}
            placeholder="Start typing an address or place"
            value={location}
          />
          <fieldset className="event-profile-options">
            <legend>Assign to profiles</legend>
            <p>Leave everyone unselected for a household-wide event.</p>
            <div>{profiles.map((profile) => (
              <label key={profile.id} style={{ borderColor: profileIds.includes(profile.id) ? profile.colour : undefined }}>
                <input
                  checked={profileIds.includes(profile.id)}
                  onChange={(event) => setProfileIds((current) => event.target.checked ? [...current, profile.id] : current.filter((id) => id !== profile.id))}
                  type="checkbox"
                />
                <span style={{ backgroundColor: profile.colour }} />{profile.name}
              </label>
            ))}</div>
          </fieldset>
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
          <div className="event-dialog-actions"><button className="secondary-button" onClick={onClose} type="button">Cancel</button><button disabled={saving || !title.trim()} type="submit">{saving ? "Adding…" : "Add to calendar"}</button></div>
        </form>
      </section>
    </div>
  );
}

export function CalendarPage() {
  const { status: authStatus } = useAuth();
  const hasPositionedTimeline = useRef(false);
  const [view, setView] = useState<CalendarView>("day");
  const [householdView, setHouseholdView] = useState(false);
  const [cursorDate, setCursorDate] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<PlannerEvent | null>(null);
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
  const { events, state, error, refresh } = useGoogleCalendarEvents(range.min, range.max);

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
    const today = new Date();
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
      {creatingEvent ? <CreateEventDialog selectedDate={selectedDate} onClose={() => setCreatingEvent(false)} onCreated={refresh} /> : null}
      {selectedEvent ? <EventColourDialog event={selectedEvent} onClose={() => setSelectedEvent(null)} onSaved={refresh} /> : null}
    </div>
  );
}
