import { useState } from "react";
import { ExternalLink, EyeOff, Plus } from "lucide-react";
import { invokeCalendar } from "../../integrations/googleCalendar";
import { personStyle } from "../../components/people";
import { useHousehold } from "../household/HouseholdContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

export function CalendarSourcesPanel() {
  const { household, profiles } = useHousehold();
  const { connection, refresh } = useGoogleCalendar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  async function save(calendarId: string, selected: boolean, profileIds: string[] = []) {
    if (!household) return;
    setBusy(true); setError(null);
    try { await invokeCalendar("setSource", { householdId: household.id, calendarId, selected, profileIds }); await refresh(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Calendar source could not be saved."); }
    finally { setBusy(false); }
  }
  if (!connection?.connected) return null;
  const sources = connection.sources ?? [];
  const addable = connection.calendars.filter((c) => c.accessRole !== "freeBusyReader" && !sources.some((s) => s.id === c.id));
  return (
    <div className="calendar-sources">
      <div className="settings-subheading">
        <h4>Calendars shown in Homebase</h4>
      </div>
      <p className="settings-description">Tick who each calendar belongs to; events without people use these.</p>
      {sources.length ? (
        <div className="list source-list">
          {sources.map((source) => {
            const isDefault = source.id === connection.defaultCalendarId;
            return (
              <fieldset aria-labelledby={`source-${source.id}-title`} className="source-row" disabled={busy} key={source.id}>
                <div className="source-row-head">
                  <span aria-hidden="true" className="source-dot" style={personStyle(source.backgroundColor)} />
                  <div className="row-main">
                    <span className="row-title" id={`source-${source.id}-title`}>{source.summary}</span>
                    <span className="row-meta">
                      {isDefault ? <span className="badge accent">Default</span> : null}
                      <span className="badge">{source.accessRole === "reader" ? "View only" : "Can edit"}</span>
                      <span>{source.ownedConnection ? "Your account" : "Another adult’s account"}</span>
                    </span>
                  </div>
                  {!isDefault ? (
                    <button
                      aria-label={`Hide ${source.summary}`}
                      className="btn btn-ghost source-hide"
                      onClick={() => void save(source.id, false)}
                      type="button"
                    >
                      <EyeOff size={16} aria-hidden="true" />Hide
                    </button>
                  ) : null}
                </div>
                {profiles.length ? (
                  <div className="people-picker source-people" role="group" aria-label={`People for ${source.summary}`}>
                    {profiles.map((p) => (
                      <label className="people-chip" key={p.id} style={personStyle(p.colour)}>
                        <input
                          checked={source.profileIds.includes(p.id)}
                          className="visually-hidden"
                          onChange={(e) => void save(source.id, true, e.target.checked ? [...source.profileIds, p.id] : source.profileIds.filter((id) => id !== p.id))}
                          type="checkbox"
                        />
                        <span aria-hidden="true" className="avatar">{p.name.trim().charAt(0).toLocaleUpperCase()}</span>
                        {p.name}
                      </label>
                    ))}
                  </div>
                ) : null}
              </fieldset>
            );
          })}
        </div>
      ) : <p className="settings-message">Only the default calendar is shown.</p>}
      {connection.canManageCalendars && addable.length ? (
        <form className="inline-form source-add" onSubmit={(e) => { e.preventDefault(); void save(adding, true).then(() => setAdding("")); }}>
          <select aria-label="Add a calendar from your Google account" value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">Add another calendar…</option>
            {addable.map((c) => <option value={c.id} key={c.id}>{c.summary}{c.accessRole === "reader" ? " (view only)" : ""}</option>)}
          </select>
          <button className="btn btn-secondary" disabled={busy || !adding} type="submit"><Plus size={16} aria-hidden="true" />Show calendar</button>
        </form>
      ) : null}
      <a className="text-link" href="https://calendar.google.com/calendar/u/0/r/settings" rel="noreferrer" target="_blank">
        Share calendars with other adults in Google Calendar<ExternalLink size={14} aria-hidden="true" />
      </a>
      {error ? <p role="alert" className="settings-error">{error}</p> : null}
    </div>
  );
}
