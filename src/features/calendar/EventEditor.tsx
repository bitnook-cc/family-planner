import { useState } from "react";
import { Plus, X } from "lucide-react";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { createGoogleCalendarEvent, invokeCalendar } from "../../integrations/googleCalendar";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { addDateDays, zonedInstant, zonedParts } from "../../lib/time";
import { useHousehold } from "../household/HouseholdContext";
import { GooglePlaceTypeahead } from "../places/GooglePlaceTypeahead";
import { PeoplePicker } from "../../components/people";
import { useGoogleCalendar } from "./GoogleCalendarContext";
import { useDialog } from "../../lib/useDialog";

const rules = ["", "RRULE:FREQ=DAILY", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "RRULE:FREQ=WEEKLY", "RRULE:FREQ=MONTHLY"];
const labels = ["Does not repeat", "Every day", "Weekdays", "Weekly", "Monthly"];

function minutesOf(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function timeOf(minutes: number) {
  const clamped = Math.min(Math.max(minutes, 0), 23 * 60 + 59);
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function EventEditor({ selectedDate, event, onClose, onSaved }: { selectedDate: string; event?: GoogleCalendarEvent; onClose: () => void; onSaved: () => void }) {
  const { household, profiles } = useHousehold();
  const { connection } = useGoogleCalendar();
  const timezone = event?.start.timeZone ?? household?.timezone ?? "Australia/Sydney";
  const initialStart = event?.start.dateTime ? zonedParts(new Date(event.start.dateTime), timezone) : null;
  const initialEnd = event?.end.dateTime ? zonedParts(new Date(event.end.dateTime), timezone) : null;
  const [operationId] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(event?.summary ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [showDescription, setShowDescription] = useState(Boolean(event?.description));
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
  const writableCalendars = (connection?.sources ?? []).filter((c) => ["writer", "owner"].includes(c.accessRole));
  const heading = event ? event.recurrence ? "Edit all events" : "Edit event" : "New event";

  const changeStartTime = (value: string) => {
    // Keep the end after the start so a quick change never produces an invalid event.
    if (value && endDate === date && minutesOf(endTime) <= minutesOf(value)) {
      setEndTime(timeOf(minutesOf(value) + Math.max(minutesOf(endTime) - minutesOf(startTime), 60)));
    }
    setStartTime(value);
  };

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

  return (
    <ModalBackdrop>
      <section ref={dialogRef} aria-label={event ? "Edit calendar event" : "Create calendar event"} aria-modal="true" className="event-dialog event-editor" role="dialog">
        <div className="event-dialog-heading">
          <h2>{heading}</h2>
          <button aria-label="Close event form" disabled={saving} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="dialog-body">
            <label className="field">
              <span>Title</span>
              <input className="title-input" maxLength={200} placeholder="What’s happening?" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>

            <div className="event-editor-when">
              <button
                aria-checked={allDay}
                className="event-all-day-toggle"
                onClick={() => setAllDay((value) => !value)}
                role="switch"
                type="button"
              >
                <span>All day</span>
                <span aria-hidden="true" className="switch-track" />
              </button>
              <div className="form-row event-datetime-row">
                <fieldset className="event-datetime">
                  <legend>Starts</legend>
                  <div>
                    <input aria-label="Start date" required type="date" value={date} onChange={(e) => { setDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} />
                    {!allDay ? <input aria-label="Start time" required type="time" value={startTime} onChange={(e) => changeStartTime(e.target.value)} /> : null}
                  </div>
                </fieldset>
                <fieldset className="event-datetime">
                  <legend>Ends</legend>
                  <div>
                    <input aria-label="End date" min={date} required type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                    {!allDay ? <input aria-label="End time" required type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /> : null}
                  </div>
                </fieldset>
              </div>
              {timezone !== household?.timezone ? <p className="field-hint">Times are in {timezone}.</p> : null}
            </div>

            <PeoplePicker
              hint="Nobody selected means it’s for the whole household. This never sends invitations."
              onChange={setProfileIds}
              selected={profileIds}
            />

            <GooglePlaceTypeahead householdId={household?.id ?? ""} id="event-location" label="Location (optional)" value={location} onChange={setLocation} />

            {!event?.recurringEventId ? (
              <label className="field">
                <span>Repeat</span>
                <select value={recurrence} disabled={complexRule} onChange={(e) => setRecurrence(e.target.value)}>
                  {rules.map((r, i) => <option key={r} value={r}>{labels[i]}</option>)}
                  {complexRule ? <option value={recurrence}>Custom Google recurrence (kept as is)</option> : null}
                </select>
              </label>
            ) : <p className="field-hint">Editing this event only. The rest of the series stays unchanged.</p>}

            {!event && writableCalendars.length > 1 ? (
              <label className="field">
                <span>Calendar</span>
                <select value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
                  {writableCalendars.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
                </select>
              </label>
            ) : null}

            {showDescription ? (
              <label className="field">
                <span>Description</span>
                <textarea maxLength={8000} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
              </label>
            ) : (
              <button className="link-button" onClick={() => setShowDescription(true)} type="button"><Plus size={16} aria-hidden="true" />Add description</button>
            )}

            {event?.attendees?.length ? <p className="field-hint">Changes notify existing Google Calendar guests.</p> : null}
            {error ? <p role="alert" className="settings-error">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            <span className="spacer" />
            <button className="btn btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={saving || !title.trim() || !navigator.onLine} type="submit">{saving ? "Saving…" : event ? "Save changes" : "Add to calendar"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}
