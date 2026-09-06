import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { supabase } from "../../integrations/supabase/client";
import { useHousehold } from "../household/HouseholdContext";
import { useNow } from "../../lib/time";
interface TravelPlan { id: string; title: string; destination: string; starts_at: string; duration_seconds: number; leave_at: string; estimated_at: string; verified_at: string; valid_until: string }
export function TravelPanel() {
  const { household } = useHousehold();
  const now = useNow();
  const [plans, setPlans] = useState<TravelPlan[]>([]);
  const [message, setMessage] = useState("Checking travel estimates…");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!household?.travelEnabled || !supabase) return;
    let active = true, busy = false;
    const load = async () => {
      if (busy || document.visibilityState === "hidden") return;
      if (!navigator.onLine) { setMessage("Offline: check your route before leaving."); return; }
      busy = true;
      try {
        const { data, error } = await supabase!.functions.invoke<{ plans: TravelPlan[]; message: string | null }>("google-routes", { body: { householdId: household.id } });
        if (error || !data) throw error;
        if (active) { setPlans(data.plans); setMessage(data.message ?? (data.plans.length ? "" : "No upcoming events with a location in the next six hours.")); }
      } catch { if (active) setMessage("Travel estimates unavailable. Check Routes API setup or open Google Maps."); }
      finally { busy = false; }
    };
    void load();
    const timer = window.setInterval(() => void load(), 120000);
    const reload = () => void load();
    window.addEventListener("online", reload); document.addEventListener("visibilitychange", reload);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("online", reload); document.removeEventListener("visibilitychange", reload); };
  }, [household, retry]);
  if (!household?.travelEnabled) return <section className="panel travel-panel"><h2>When to leave</h2><p>Optional driving estimates from your household location.</p><NavLink to="/settings">Set up travel estimates</NavLink></section>;
  const upcoming = plans.filter((p) => Date.parse(p.starts_at) > now.getTime() && Date.parse(p.valid_until) > now.getTime());
  const format = (date: string) => new Intl.DateTimeFormat("en-AU", { timeZone: household.timezone, hour: "numeric", minute: "2-digit" }).format(new Date(date));
  return <section className="panel travel-panel" aria-label="When to leave"><h2>When to leave</h2>
    <p>From {household.weatherLocation?.name} · {household.travelBufferMinutes ?? 10} min arrival buffer</p>
    {message ? <p role="status">{message}</p> : null}
    {upcoming.slice(0, 3).map((plan) => {
      const stale = now.getTime() - Date.parse(plan.verified_at) > 3 * 60000 || !navigator.onLine || Boolean(message);
      const url = new URL("https://www.google.com/maps/dir/");
      url.searchParams.set("api", "1"); url.searchParams.set("destination", plan.destination); url.searchParams.set("travelmode", "driving");
      if (household.weatherLocation) url.searchParams.set("origin", `${household.weatherLocation.latitude},${household.weatherLocation.longitude}`);
      return <div className="travel-plan" key={plan.id}><div><strong>{plan.title}</strong><p>{stale ? "Last estimate" : Date.parse(plan.leave_at) <= now.getTime() ? "Leave now" : "Leave by"} {format(plan.leave_at)} · about {Math.ceil(plan.duration_seconds / 60)} min driving</p><small>Traffic estimated at {format(plan.estimated_at)} · Google Maps</small></div><a href={url.toString()} target="_blank" rel="noreferrer">Check route</a></div>;
    })}
    {!upcoming.length && !message ? <p>Estimates have expired. Refresh before heading out.</p> : null}
    <button className="secondary-button" type="button" onClick={() => setRetry((n) => n + 1)}>Refresh travel</button><p className="settings-footnote">Current traffic, not a guaranteed arrival time. Confirm the address and conditions in Google Maps.</p>
  </section>;
}
