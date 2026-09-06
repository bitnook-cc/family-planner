import { NavLink } from "react-router-dom";
import { useHousehold } from "../household/HouseholdContext";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import { useGoogleCalendarEvents } from "../calendar/calendarEvents";
import { addDateDays, useNow, zonedInstant, zonedParts } from "../../lib/time";
import { scheduledTomorrow } from "./planning";

export function TomorrowPreview() {
  const { household } = useHousehold();
  const { tasks } = useResponsibilities();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const tomorrow = addDateDays(zonedParts(useNow(), timezone).date, 1);
  const { events, state, error } = useGoogleCalendarEvents(zonedInstant(tomorrow, "00:00", timezone), zonedInstant(addDateDays(tomorrow, 1), "00:00", timezone));
  const planned = tasks.filter((t) => scheduledTomorrow(t, tomorrow));
  return <section className="panel tomorrow-preview" aria-labelledby="tomorrow-title">
    <div className="section-header"><div><p className="section-eyebrow">A little preparation</p><h2 id="tomorrow-title">Tomorrow</h2></div><NavLink to={`/calendar?date=${tomorrow}`}>See calendar</NavLink></div>
    {state === "loading" ? <p role="status">Loading tomorrow…</p> : error ? <p role="status">{error}</p> : null}
    {events.slice(0, 3).map((event) => <p key={event.id}><strong>{event.allDay ? "All day" : event.start}</strong> · {event.title}</p>)}
    {events.length > 3 ? <p>+{events.length - 3} more events</p> : null}
    {state === "ready" && !events.length ? <p>No calendar events planned.</p> : null}
    <p>{planned.length} {planned.length === 1 ? "task or routine" : "tasks and routines"} scheduled. Recurring routines start fresh.</p>
    <NavLink to="/tasks?filter=upcoming">Review upcoming tasks</NavLink>
  </section>;
}
