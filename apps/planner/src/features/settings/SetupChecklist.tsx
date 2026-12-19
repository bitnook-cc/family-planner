import { useEffect, useState } from "react";
import { CheckCircle2, ChevronRight, Circle, ListChecks } from "lucide-react";
import { countHouseholdPushDevices } from "../../integrations/pushNotifications";
import { readLocal, writeLocal } from "../../lib/localCache";
import { useAuth } from "../auth/AuthContext";
import { useGoogleCalendar } from "../calendar/GoogleCalendarContext";
import { useHousehold } from "../household/HouseholdContext";
import { usePwaInstall } from "../install/PwaInstallContext";
import { setupSteps } from "./setupSteps";

const hiddenKey = "homebase:setup-checklist-hidden:v1";

/** Whether this device, or any family device, has notifications turned on. */
function usePushSubscribed(householdId: string | undefined) {
  const [subscribed, setSubscribed] = useState(false);
  const [familyDevices, setFamilyDevices] = useState(0);
  useEffect(() => {
    if (!householdId) return;
    let active = true;
    void countHouseholdPushDevices(householdId).then((count) => { if (active) setFamilyDevices(count); });
    return () => { active = false; };
  }, [householdId]);
  useEffect(() => {
    let active = true;
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    void navigator.serviceWorker.getRegistration()
      .then((registration) => registration?.pushManager?.getSubscription() ?? null)
      .then((subscription) => { if (active) setSubscribed(Boolean(subscription)); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  return subscribed || familyDevices > 0;
}

function scrollToCard(titleId: string) {
  const heading = document.getElementById(titleId);
  const card = heading?.closest("section") ?? heading;
  if (!card) return;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  card.classList.add("setup-target");
  window.setTimeout(() => card.classList.remove("setup-target"), 1600);
}

/** Compact "Finish setup" card; disappears once everything is done or hidden. */
export function SetupChecklist() {
  const { status } = useAuth();
  const { state: householdState, household, profiles } = useHousehold();
  const { state: calendarState, connection } = useGoogleCalendar();
  const { installed } = usePwaInstall();
  const pushRegistered = usePushSubscribed(household?.id);
  const [hidden, setHidden] = useState(() => readLocal<boolean>(hiddenKey) === true);
  const demo = status === "unconfigured";

  if (hidden || householdState !== "ready" || (!demo && calendarState === "loading" && !connection)) return null;
  const steps = setupSteps({
    demo,
    profileCount: profiles.length,
    calendarConnected: Boolean(connection?.connected),
    calendarSources: connection?.sources ?? [],
    hasHomeLocation: Boolean(household?.weatherLocation),
    pushRegistered,
    installed,
  });
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;

  return (
    <section className="panel setup-checklist" aria-labelledby="setup-checklist-title">
      <div className="setup-checklist-head">
        <span className="setup-checklist-icon" aria-hidden="true"><ListChecks size={20} /></span>
        <div>
          <h2 id="setup-checklist-title">Finish setup</h2>
          <p>{done} of {steps.length} done</p>
        </div>
        <button
          className="btn btn-ghost"
          onClick={() => { writeLocal(hiddenKey, true); setHidden(true); }}
          type="button"
        >
          Hide
        </button>
      </div>
      <div className="setup-checklist-progress" aria-hidden="true"><span style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ul className="setup-steps">
        {steps.map((step) => (
          <li key={step.id}>
            <button
              className={`setup-step${step.done ? " done" : ""}`}
              onClick={() => scrollToCard(step.target)}
              type="button"
            >
              {step.done
                ? <CheckCircle2 className="setup-step-check" size={20} aria-hidden="true" />
                : <Circle className="setup-step-check" size={20} aria-hidden="true" />}
              <span className="setup-step-label">{step.label}<span className="visually-hidden">{step.done ? " (done)" : " (to do)"}</span></span>
              {!step.done ? <ChevronRight size={16} aria-hidden="true" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
