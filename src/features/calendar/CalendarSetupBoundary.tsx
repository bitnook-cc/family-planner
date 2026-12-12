import { useState } from "react";
import type { ReactNode } from "react";
import { useDebugChange, useDebugMount } from "../../lib/debug";
import { CalendarX2, Check, LockKeyhole, RotateCw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { CalendarConnectionPanel } from "./CalendarConnectionPanel";
import { useCalendarReplica } from "./CalendarReplicaContext";
import { useGoogleCalendar } from "./GoogleCalendarContext";

function BrandMark() {
  return (
    <div className="brand-lockup" aria-label="Homebase" role="img">
      <img src="/homebase-mark.svg" alt="" />
      <span aria-hidden="true">homebase</span>
    </div>
  );
}

export function CalendarSetupBoundary({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { state: householdState, error: householdError, refresh: refreshHousehold } = useHousehold();
  const { connection, state, connect } = useGoogleCalendar();
  const { state: replicaState, hasReplica, reconnectNeeded } = useCalendarReplica();
  const [reconnectDeferred, setReconnectDeferred] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectError, setReconnectError] = useState<string | null>(null);
  const screen = status === "unconfigured" ? "app (demo)"
    : householdState === "error" ? "household error"
      : householdState === "loading" ? "loading: household"
        : (state === "idle" || state === "loading") && !connection ? `loading: calendar status (${state})`
          : Boolean(connection?.defaultCalendarId) && !hasReplica && (replicaState === "idle" || replicaState === "loading") ? `loading: calendar events (${replicaState})`
            : connection?.connected && connection.defaultCalendarId && reconnectNeeded && !reconnectDeferred ? "reconnect Google Calendar"
            : connection?.connected && connection.defaultCalendarId ? "app"
              : "calendar setup";
  useDebugMount("CalendarSetupBoundary");
  useDebugChange("screen", screen);

  if (status === "unconfigured") return children;
  if (householdState === "error") {
    return (
      <main className="setup-screen">
        <section className="setup-card">
          <BrandMark />
          <h1>We couldn’t load your household</h1>
          <p className="settings-error" role="alert">{householdError}</p>
          <button className="btn btn-lg" onClick={() => void refreshHousehold()} type="button">
            <RotateCw size={18} aria-hidden="true" />Try again
          </button>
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
          <BrandMark />
          <span className="spinner" aria-hidden="true" />
          <p>Loading your homebase…</p>
        </div>
      </main>
    );
  }
  if (connection?.connected && connection.defaultCalendarId && reconnectNeeded && !reconnectDeferred) {
    const source = connection.sources?.find((candidate) => candidate.id === connection.defaultCalendarId);
    const connectedByOtherAdult = source ? !source.ownedConnection : false;
    return (
      <main className="setup-screen">
        <section className="setup-card" aria-labelledby="reconnect-title">
          <BrandMark />
          <span className="setup-reconnect-icon" aria-hidden="true"><CalendarX2 size={28} /></span>
          <h1 id="reconnect-title">Reconnect Google Calendar</h1>
          <p className="setup-intro">
            Google no longer lets Homebase read the family calendar. This happens when access expires or is
            removed in your Google account. Reconnect to pick up where you left off: your calendar
            choices and settings stay as they are.
          </p>
          {connectedByOtherAdult ? (
            <p className="setup-intro">
              Another adult connected this calendar. If reconnecting with your account doesn’t fix it, ask them to
              open Homebase and reconnect.
            </p>
          ) : null}
          <button
            className="btn btn-lg"
            disabled={reconnecting}
            onClick={() => {
              setReconnectError(null);
              setReconnecting(true);
              void connect().catch(() => {
                setReconnecting(false);
                setReconnectError("Google sign-in could not be started. Please try again.");
              });
            }}
            type="button"
          >
            {reconnecting ? "Opening Google…" : "Reconnect Google Calendar"}
          </button>
          <button className="btn btn-ghost" onClick={() => setReconnectDeferred(true)} type="button">
            Not now
          </button>
          {reconnectError ? <p className="settings-error" role="alert">{reconnectError}</p> : null}
          <p className="setup-privacy">
            <LockKeyhole size={15} aria-hidden="true" />
            Google credentials stay encrypted on the server, never in this browser.
          </p>
        </section>
      </main>
    );
  }
  if (connection?.connected && connection.defaultCalendarId) {
    return children;
  }

  return (
    <main className="setup-screen">
      <section className="setup-card">
        <BrandMark />
        <ol className="setup-progress" aria-label="Setup progress">
          <li className="complete">
            <span className="setup-step-dot"><Check size={14} aria-hidden="true" /></span>
            <span>Sign in<span className="visually-hidden"> (done)</span></span>
          </li>
          <li className="active" aria-current="step">
            <span className="setup-step-dot">2</span>
            <span>Calendar</span>
          </li>
          <li>
            <span className="setup-step-dot">3</span>
            <span>Ready</span>
          </li>
        </ol>
        <h1>Choose the family calendar</h1>
        <p className="setup-intro">
          {user?.email ? <>Signed in as <strong>{user.email}</strong>. </> : null}
          Connect Google Calendar, then pick a calendar everyone shares or create a new one.
        </p>
        <CalendarConnectionPanel variant="setup" />
        <p className="setup-privacy">
          <LockKeyhole size={15} aria-hidden="true" />
          Google credentials stay encrypted on the server, never in this browser.
        </p>
      </section>
    </main>
  );
}
