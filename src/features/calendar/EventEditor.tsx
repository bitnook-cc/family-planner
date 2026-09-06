import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { createGoogleCalendarEvent, invokeCalendar } from "../../integrations/googleCalendar";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { addDateDays, zonedInstant, zonedParts } from "../../lib/time";
import { useHousehold } from "../household/HouseholdContext";
import { GooglePlaceTypeahead } from "../places/GooglePlaceTypeahead";
import { useGoogleCalendar } from "./GoogleCalendarContext";
import { useDialog } from "../../lib/useDialog";

const rules = ["", "RRULE:FREQ=DAILY", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "RRULE:FREQ=WEEKLY", "RRULE:FREQ=MONTHLY"];
const labels = ["Does not repeat", "Every day", "Weekdays", "Weekly", "Monthly"];

export function EventEditor({ selectedDate, event, onClose, onSaved }: { selectedDate: string; event?: GoogleCalendarEvent; onClose: () => void; onSaved: () => void }) {
  const { household, profiles } = useHousehold();
  const { connection } = useGoogleCalendar();
  const timezone = event?.start.timeZone ?? household?.timezone ?? "Australia/Sydney";
  const initialStart = event?.start.dateTime ? zonedParts(new Date(event.start.dateTime), timezone) : null;
  const initialEnd = event?.end.dateTime ? zonedParts(new Date(event.end.dateTime), timezone) : null;
  const [operationId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(event?.summary ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [calendarId, setCalendarId] = useState(event?.calendarId ?? connection?.defaultCalendarId ?? "");
  const [date, setDate] = useState(event?.start.date ?? initialStart?.date ?? selectedDate);
  const [endDate, setEndDate] = useState(event?.end.date ? addDateDays(event.end.date, -1) : initialEnd?.date ?? selectedDate);
  const [startTime, setStartTime] = useState(initialStart?.time.slice(0, 5) ?? "09:00");
  const [endTime, setEndTime] = useState(initialEnd?.time.slice(0, 5) ?? "10:00");
  const [allDay, setAllDay] = useState(Boolean(event?.start.date));
  const [location, setLocation] = useState(event?.location ?? "");
  const [recurrence, setRecurrence] = useState(event?.recurrence?.[0] ?? "");
  const [profileIds, setProfileIds] = useState<string[]>(() => {
    try {
      const ids: unknown = JSON.parse(event?.extendedProperties?.shared?.familyPlannerProfileIds ?? "null") ?? event?.mappedProfileIds ?? [];
      return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && profiles.some((p) => p.id === id)) : [];
    } catch { return []; }
  });
  const [saving, setSaving] = useState(false);
  const dialogRef = useDialog(onClose, saving);
  const [error, setError] = useState<string | null>(null);
  const complexRule = (event?.recurrence?.length ?? 0) > 1 || !rules.includes(recurrence);
  useEffect(() => {
    const close = (key: KeyboardEvent) => { if (key.key === "Escape" && !saving) onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose, saving]);

  async function save() {
    if (!household || saving) return;
    setSaving(true); setError(null);
    try {
      const start = allDay ? date : zonedInstant(date, startTime, timezone).toISOString();
      const end = allDay ? addDateDays(endDate, 1) : zonedInstant(endDate, endTime, timezone).toISOString();
      if (new Date(end) <= new Date(start)) throw new Error("The end must be after the start.");
      const input = { summary: title.trim(), description, calendarId, location, profileIds, allDay, start, end, operationId,
        ...(!event?.recurringEventId && !complexRule ? { recurrence: recurrence ? [recurrence] : [] } : {}),
      };
      if (event) await invokeCalendar("updateEvent", { householdId: household.id, ...input, eventId: event.id, etag: event.etag });
      else await createGoogleCalendarEvent(household.id, input);
      onSaved(); onClose();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The event could not be saved."); }
    finally { setSaving(false); }
  }
  return <ModalBackdrop>
    <section ref={dialogRef} aria-label={event ? "Edit calendar event" : "Create calendar event"} aria-modal="true" className="event-dialog" role="dialog">
      <div className="event-dialog-heading"><h3>{event ? event.recurrence ? "Edit entire series" : "Edit event" : "Add event"}</h3><button aria-label="Close event form" disabled={saving} onClick={onClose} type="button"><X size={19} /></button></div>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p>Times are in {timezone}. {event?.attendees?.length ? "Changes notify existing Google Calendar guests." : "Profile assignments do not invite guests."}</p>
        <label><span>Calendar</span><select value={calendarId} disabled={Boolean(event)} onChange={(e) => setCalendarId(e.target.value)}>
          {(connection?.sources ?? []).filter((c) => ["writer", "owner"].includes(c.accessRole)).map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
          {!connection?.sources?.length ? <option value={calendarId}>Household calendar</option> : null}
        </select></label>
        <label><span>Title</span><input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label><span>Date</span><input type="date" required value={date} onChange={(e) => { setDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} /></label>
        <label><span>End date (inclusive for all-day events)</span><input type="date" required value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} /></label>
        <label className="event-all-day"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /><span>All day</span></label>
        {!allDay ? <div className="event-time-fields"><label><span>Starts</span><input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} /></label><label><span>Ends</span><input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} /></label></div> : null}
        {!event?.recurringEventId ? <label><span>Repeat</span><select value={recurrence} disabled={complexRule} onChange={(e) => setRecurrence(e.target.value)}>{rules.map((r, i) => <option key={r} value={r}>{labels[i]}</option>)}{complexRule ? <option value={recurrence}>Custom Google recurrence (preserved)</option> : null}</select></label> : <p>Editing this occurrence only. The series schedule stays unchanged.</p>}
        <GooglePlaceTypeahead householdId={household?.id ?? ""} id="event-location" label="Location (optional)" value={location} onChange={setLocation} />
        <label><span>Description</span><textarea maxLength={8000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <fieldset className="event-profile-options"><legend>Assign to profiles</legend><p>Leave everyone unselected for a household-wide event.</p><div>{profiles.map((p) => <label key={p.id}><input type="checkbox" checked={profileIds.includes(p.id)} onChange={(e) => setProfileIds((ids) => e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))} />{p.name}</label>)}</div></fieldset>
        {error ? <p role="alert" className="settings-error">{error}</p> : null}
        <div className="event-dialog-actions"><button className="secondary-button" disabled={saving} onClick={onClose} type="button">Cancel</button><button disabled={saving || !title.trim() || !navigator.onLine} type="submit">{saving ? "Saving…" : event ? "Save changes" : "Add to calendar"}</button></div>
      </form>
    </section>
  </ModalBackdrop>;
}
