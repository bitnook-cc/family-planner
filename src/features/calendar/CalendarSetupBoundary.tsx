import type { ReactNode } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { CalendarConnectionPanel } from "./CalendarConnectionPanel";
import { useCalendarReplica } from "./CalendarReplicaContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

export function CalendarSetupBoundary({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { state: householdState, error: householdError, refresh: refreshHousehold } = useHousehold();
  const { connection, state } = useGoogleCalendar();
  const { state: replicaState, hasReplica } = useCalendarReplica();

  if (status === "unconfigured") return children;
  if (householdState === "error") {
    return (
      <main className="setup-screen">
        <section className="setup-card">
          <div className="setup-brand" aria-label="Homebase">
            <img src="/homebase-mark.svg" alt="" />
            <span>homebase</span>
          </div>
          <p className="section-eyebrow">Household setup</p>
          <h1>We couldn’t load your household</h1>
          <p className="settings-error" role="alert">{householdError}</p>
          <button onClick={() => void refreshHousehold()} type="button">Try again</button>
        </section>
      </main>
    );
  }
  if (
    householdState === "loading" ||
    ((state === "idle" || state === "loading") && !connection) ||
    (Boolean(connection?.defaultCalendarId) &&
      !hasReplica &&
      (replicaState === "idle" || replicaState === "loading"))
  ) {
    return (
      <main className="setup-screen startup-loading-screen" aria-live="polite">
        <div className="startup-loading" role="status">
          <div className="startup-wordmark" aria-label="Homebase">
            <img src="/homebase-mark.svg" alt="" />
            <span>homebase</span>
          </div>
          <span className="startup-spinner" aria-hidden="true" />
          <p>Loading your homebase…</p>
        </div>
      </main>
    );
  }
  if (connection?.connected && connection.defaultCalendarId) {
    return children;
  }

  return (
    <main className="setup-screen">
      <section className="setup-card">
        <div className="setup-brand" aria-label="Homebase">
          <img src="/homebase-mark.svg" alt="" />
          <span>homebase</span>
        </div>
        <div className="setup-progress" aria-label="Setup progress">
          <span className="complete">
            <Check size={15} aria-hidden="true" />
            Account
          </span>
          <span className="active">2 · Calendar</span>
          <span>3 · Homebase</span>
        </div>
        <p className="section-eyebrow">One last step</p>
        <h1>Choose the family calendar</h1>
        <p className="setup-intro">
          Signed in as {user?.email}. Connect Google Calendar, then choose an existing writable
          calendar or create a new one for the household.
        </p>
        <CalendarConnectionPanel variant="setup" />
        <p className="setup-privacy">
          <LockKeyhole size={15} aria-hidden="true" />
          Google credentials stay encrypted on the server and are never stored in this browser.
        </p>
      </section>
    </main>
  );
}
