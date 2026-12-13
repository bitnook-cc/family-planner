import { useEffect, useState } from "react";
import { supabase } from "../../integrations/supabase/client";
import { useHousehold } from "../household/HouseholdContext";

export interface TravelPlan { id: string; title: string; destination: string; starts_at: string; duration_seconds: number; leave_at: string; estimated_at: string; verified_at: string; valid_until: string }

/**
 * Leave-by estimates for upcoming events with a location. Travel is opt-in:
 * without it this returns nothing. Refreshes every two minutes while visible.
 */
export function useTravelPlans() {
  const { household } = useHousehold();
  const [plans, setPlans] = useState<TravelPlan[]>([]);
  const enabled = Boolean(household?.travelEnabled && supabase);
  const householdId = household?.id;
  useEffect(() => {
    if (!enabled || !householdId) return;
    let active = true, busy = false;
    const load = async () => {
      if (busy || document.visibilityState === "hidden" || !navigator.onLine) return;
      busy = true;
      try {
        const { data, error } = await supabase!.functions.invoke<{ plans: TravelPlan[] }>("google-routes", { body: { householdId } });
        if (error || !data) throw error;
        if (active) setPlans(data.plans);
      } catch {
        // Keep the last estimates; the event still shows without a leave-by time.
      } finally { busy = false; }
    };
    void load();
    const timer = window.setInterval(() => void load(), 120000);
    const reload = () => void load();
    window.addEventListener("online", reload); document.addEventListener("visibilitychange", reload);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("online", reload); document.removeEventListener("visibilitychange", reload); };
  }, [enabled, householdId]);
  return enabled ? plans : [];
}

/** The estimate for an event, matched on title and start time. */
export function travelPlanFor(plans: TravelPlan[], title: string, startDateTime: string | undefined, now: number) {
  if (!startDateTime) return null;
  const starts = Date.parse(startDateTime);
  return plans.find((plan) => plan.title === title && Date.parse(plan.starts_at) === starts && Date.parse(plan.valid_until) > now) ?? null;
}
