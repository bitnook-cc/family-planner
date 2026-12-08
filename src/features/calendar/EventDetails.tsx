import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  MapPin,
  Pencil,
  Repeat,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import type { PlannerEvent } from "../../data/fixtures";
import { invokeCalendar, setGoogleCalendarEventColour } from "../../integrations/googleCalendar";
import type { GoogleCalendarEvent } from "../../integrations/googleCalendar";
import { Avatar, personStyle } from "../../components/people";
import { useToast } from "../../components/Toast";
import { useDialog } from "../../lib/useDialog";
import { useAuth } from "../auth/AuthContext";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { EventEditor } from "./EventEditor";

type Scope = "instance" | "series";
type FooterMode = "idle" | "edit-scope" | "delete-scope" | "delete-confirm";

const fullDate = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short" });

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(value: string, days: number) {
  const date = dateFromKey(value);
  date.setDate(date.getDate() + days);
  return date;
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** Google descriptions may contain simple HTML; show them as plain text. */
function plainDescription(value: string) {
  const withBreaks = value.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li)>/gi, "\n");
  if (!/[<&]/.test(withBreaks)) return withBreaks.trim();
  const text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent ?? "";
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

function whenLabel(event: PlannerEvent, timezone: string) {
  const source = event.sourceEvent;
  if (event.allDay) {
    const start = source?.start.date;
    const endExclusive = source?.end.date;
    if (start && endExclusive && (event.multiDayTotal ?? 1) > 1) {
      return { primary: `${shortDate.format(dateFromKey(start))} – ${shortDate.format(addDays(endExclusive, -1))}`, secondary: "All day" };
    }
    return { primary: fullDate.format(dateFromKey(event.date)), secondary: "All day" };
  }
  if ((event.multiDayTotal ?? 1) > 1 && event.startDateTime && event.endDateTime) {
    const format = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    return { primary: `${format.format(new Date(event.startDateTime))} –`, secondary: format.format(new Date(event.endDateTime)) };
  }
  return { primary: fullDate.format(dateFromKey(event.date)), secondary: event.end ? `${event.start} – ${event.end}` : event.start };
}

const rsvpLabels: Record<string, string> = {
  accepted: "Going",
  declined: "Declined",
  tentative: "Maybe",
  needsAction: "Awaiting reply",
};

function DetailRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="event-detail-row">
      <span aria-hidden="true" className="event-detail-icon">{icon}</span>
      <div className="event-detail-content">
        <span className="visually-hidden">{label}: </span>
        {children}
      </div>
    </div>
  );
}

export function EventDetails({ event, onClose, onChanged }: {
  event: PlannerEvent;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { status } = useAuth();
  const { household, profiles } = useHousehold();
  const { byId } = usePlannerProfiles();
  const toast = useToast();
  const online = useOnline();
  const [editing, setEditing] = useState<GoogleCalendarEvent | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<FooterMode>("idle");
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialog(onClose, saving, !editing);
  const timezone = household?.timezone ?? "Australia/Sydney";
  const source = event.sourceEvent;
  const signedIn = status === "signedIn";
  const writable = ["writer", "owner"].includes(source?.accessRole ?? "");
  const canWrite = signedIn && writable && online && Boolean(source);
  const recurring = Boolean(source?.recurringEventId);
  const people = (event.profiles.length ? event.profiles : ["family"]).map((id) => profileOrHousehold(byId, id));
  const personColour = profileOrHousehold(byId, event.profiles[0]).colour;
  const colour = event.colour ?? personColour;
  const when = whenLabel(event, timezone);
  const rawDescription = source?.description;
  const description = useMemo(() => (rawDescription ? plainDescription(rawDescription) : ""), [rawDescription]);
  const swatches = [...new Set([...profiles.map((profile) => profile.colour), "#2f7cf6", "#ff6a4d", "#f5a300", "#ec4899", "#8b5cf6", "#14b8a6"])].slice(0, 8);

  async function saveColour(next: string | null) {
    if (!household) return;
    setSaving(true);
    setError(null);
    try {
      await setGoogleCalendarEventColour(household.id, event.sourceId ?? event.id, next, source?.calendarId);
      onChanged();
      onClose();
    } catch {
      setError("The Homebase colour could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function edit(scope: Scope) {
    if (!household || !source) return;
    setSaving(true);
    setError(null);
    try {
      const result = await invokeCalendar<{ event: GoogleCalendarEvent }>("getEvent", { householdId: household.id, calendarId: source.calendarId, eventId: event.sourceId, scope });
      setEditing({ ...source, ...result.event, recurringEventId: result.event.recurringEventId, recurrence: result.event.recurrence });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The event could not be loaded.");
      setMode("idle");
    } finally {
      setSaving(false);
    }
  }

  async function remove(scope: Scope) {
    if (!household || !source) return;
    setSaving(true);
    setError(null);
    try {
      const result = await invokeCalendar<{ event: GoogleCalendarEvent }>("getEvent", { householdId: household.id, calendarId: source.calendarId, eventId: event.sourceId, scope });
      await invokeCalendar("deleteEvent", { householdId: household.id, calendarId: source.calendarId, eventId: result.event.id, etag: result.event.etag });
      onChanged();
      onClose();
      toast({ message: scope === "series" ? `Deleted all “${event.title}” events` : `Deleted “${event.title}”` });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The event could not be deleted.");
      setMode("idle");
      setSaving(false);
    }
  }

  if (editing) return <EventEditor selectedDate={event.date} event={editing} onClose={onClose} onSaved={onChanged} />;

  const footer = (() => {
    if (mode === "edit-scope" || mode === "delete-scope") {
      const deleting = mode === "delete-scope";
      return (
        <>
          <span className="event-scope-prompt">{deleting ? "Delete which events?" : "Edit which events?"}</span>
          <span className="spacer" />
          <button className="btn btn-secondary" disabled={saving} onClick={() => setMode("idle")} type="button">Cancel</button>
          <button
            className={deleting ? "btn btn-danger confirming" : "btn btn-secondary"}
            disabled={saving}
            onClick={() => void (deleting ? remove("instance") : edit("instance"))}
            type="button"
          >This event</button>
          <button
            className={deleting ? "btn btn-danger confirming" : "btn"}
            disabled={saving}
            onClick={() => void (deleting ? remove("series") : edit("series"))}
            type="button"
          >All events</button>
        </>
      );
    }
    return (
      <>
        {canWrite ? (
          <button
            className={`btn btn-danger${mode === "delete-confirm" ? " confirming" : ""}`}
            disabled={saving}
            onClick={() => {
              if (recurring) setMode("delete-scope");
              else if (mode === "delete-confirm") void remove("instance");
              else setMode("delete-confirm");
            }}
            type="button"
          >
            <Trash2 size={17} aria-hidden="true" />{mode === "delete-confirm" ? "Tap again to delete" : "Delete"}
          </button>
        ) : null}
        <span className="spacer" />
        {event.htmlLink ? (
          <a className="btn btn-ghost" href={event.htmlLink} rel="noreferrer" target="_blank">
            <ExternalLink size={17} aria-hidden="true" />Open in Google Calendar
          </a>
        ) : null}
        {canWrite ? (
          <button className="btn" disabled={saving} onClick={() => (recurring ? setMode("edit-scope") : void edit("instance"))} type="button">
            <Pencil size={17} aria-hidden="true" />Edit
          </button>
        ) : <button className="btn btn-secondary" onClick={onClose} type="button">Done</button>}
      </>
    );
  })();

  const readOnlyReason = !source || !signedIn
    ? null
    : !writable
      ? "This calendar is read-only in Google Calendar."
      : !online
        ? "You’re offline. Editing is available when you reconnect."
        : null;

  return (
    <ModalBackdrop>
      <section
        ref={dialogRef}
        aria-label={`Event: ${event.title}`}
        aria-modal="true"
        className="event-dialog event-details"
        role="dialog"
        style={personStyle(colour)}
      >
        <div className="event-dialog-heading">
          <div className="event-details-title">
            <span aria-hidden="true" className="event-details-swatch" />
            <h2>{event.title}</h2>
          </div>
          <button aria-label="Close event details" disabled={saving} onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="dialog-body event-details-body">
          <DetailRow icon={<Clock size={20} />} label="When">
            <strong>{when.primary}</strong>
            <span>{when.secondary}{recurring ? <span className="event-detail-inline"><Repeat size={14} aria-hidden="true" />Repeats</span> : null}</span>
          </DetailRow>

          {event.location ? (
            <DetailRow icon={<MapPin size={20} />} label="Location">
              <a
                className="event-detail-link"
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(event.location)}`}
                rel="noreferrer"
                target="_blank"
              >{event.location}</a>
              <span>Directions in Google Maps</span>
            </DetailRow>
          ) : null}

          <DetailRow icon={<Users size={20} />} label="People">
            <ul className="event-detail-people">
              {people.map((person) => (
                <li key={person.id}><Avatar profile={person} size="sm" />{person.name}</li>
              ))}
            </ul>
          </DetailRow>

          {source?.hangoutLink ? (
            <DetailRow icon={<Video size={20} />} label="Video call">
              <a className="event-detail-link" href={source.hangoutLink} rel="noreferrer" target="_blank">Join video call</a>
            </DetailRow>
          ) : null}

          {source?.calendarSummary ? (
            <DetailRow icon={<CalendarDays size={20} />} label="Calendar">
              <span>{source.calendarSummary}</span>
            </DetailRow>
          ) : null}

          {description ? <p className="event-detail-description">{description}</p> : null}

          {source?.attendees?.length ? (
            <section aria-label="Guests" className="event-detail-guests">
              <h3>{source.attendees.length} {source.attendees.length === 1 ? "guest" : "guests"}</h3>
              <ul>
                {source.attendees.map((guest, index) => {
                  const state = guest.responseStatus ?? "needsAction";
                  return (
                    <li key={guest.email ?? index}>
                      <span className="event-guest-name">{guest.displayName ?? guest.email}</span>
                      <span className={`event-rsvp ${state}`}>
                        {state === "accepted" ? <Check size={14} aria-hidden="true" /> : state === "declined" ? <X size={14} aria-hidden="true" /> : <HelpCircle size={14} aria-hidden="true" />}
                        {rsvpLabels[state] ?? state}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {signedIn && source ? (
            <section aria-labelledby="event-colour-heading" className="event-colour-section">
              <div className="event-colour-header">
                <h3 id="event-colour-heading">Colour in Homebase only</h3>
                <button className="link-button" disabled={saving || !event.colour || !online} onClick={() => void saveColour(null)} type="button">Use person colour</button>
              </div>
              <div className="event-colour-options">
                {swatches.map((swatch) => (
                  <button
                    aria-label={`Use colour ${swatch}`}
                    aria-pressed={event.colour === swatch}
                    disabled={saving || !online}
                    key={swatch}
                    onClick={() => void saveColour(swatch)}
                    style={personStyle(swatch)}
                    type="button"
                  >{event.colour === swatch ? <Check size={16} aria-hidden="true" /> : null}</button>
                ))}
              </div>
              <p className="field-hint">Google Calendar is not changed.</p>
            </section>
          ) : null}

          {readOnlyReason ? <p className="calendar-data-message">{readOnlyReason}</p> : null}
          {error ? <p className="settings-error" role="alert">{error}</p> : null}
        </div>
        <div className="dialog-footer">{footer}</div>
      </section>
    </ModalBackdrop>
  );
}
