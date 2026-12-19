import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useDebugChange, useDebugMount } from "../../lib/debug";
import { CalendarX2, Check, CircleAlert, ExternalLink, LockKeyhole, RotateCw } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { FamilyCalendarPicker } from "./FamilyCalendarPicker";
import { OtherCalendarsChecklist } from "./OtherCalendarsChecklist";
import { addableCalendars, claimCalendarAutoConnect } from "./calendarChoices";
import { markGoogleReturnShown, takeGoogleReturn } from "./googleReturn";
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
  const { status } = useAuth();
  const { state: householdState, error: householdError, refresh: refreshHousehold } = useHousehold();
  const { connection, state, connect } = useGoogleCalendar();
  const { state: replicaState, hasReplica, reconnectNeeded } = useCalendarReplica();
  const [reconnectDeferred, setReconnectDeferred] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectError, setReconnectError] = useState<string | null>(null);
  const [familyChosen, setFamilyChosen] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(() => {
    const result = takeGoogleReturn();
    if (result?.status !== "error") return null;
    markGoogleReturnShown();
    return result.message;
  });
  const startConnect = useCallback(() => {
    setConnectError(null);
    setAuthorizing(true);
    void connect().catch(() => {
      setAuthorizing(false);
      setConnectError("Google couldn’t be opened. Please try again.");
    });
  }, [connect]);
  const otherCalendars = addableCalendars(connection);
  const choosingOthers = familyChosen && Boolean(connection?.defaultCalendarId) && otherCalendars.length > 0;
  const needsConnect = status === "signedIn" && state === "ready" && Boolean(connection) && !connection?.connected;
  // Right after sign-in, go straight on to Google's calendar screen: once per tab, never after an error.
  useEffect(() => {
    if (!needsConnect || connectError || !claimCalendarAutoConnect()) return;
    void connect().catch(() => setConnectError("Google couldn’t be opened. Please try again."));
  }, [needsConnect, connectError, connect]);
  const screen = status === "unconfigured" ? "app (demo)"
    : householdState === "error" ? "household error"
    : choosingOthers ? "setup: other calendars"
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
  if (choosingOthers) {
    return (
      <SetupCard
        step={2}
        title="Show other calendars too?"
        intro="Add the kids’ school calendar, a work calendar or anything else. Tick whose each one is so its events show with the right person."
      >
        <OtherCalendarsChecklist
          allowNone
          calendars={otherCalendars}
          onDone={() => setFamilyChosen(false)}
          submitLabel="Done"
        />
      </SetupCard>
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
    <CalendarSetup
      authorizing={authorizing}
      onConnect={startConnect}
      connectError={connectError}
      onFamilySaving={() => setFamilyChosen(true)}
    />
  );
}

const setupSteps = ["Connect Google", "Family calendar", "Other calendars"];

function SetupProgress({ step }: { step: number }) {
  return (
    <ol className="setup-progress" aria-label="Setup progress">
      {setupSteps.map((label, index) => (
        <li
          aria-current={index === step ? "step" : undefined}
          className={index < step ? "complete" : index === step ? "active" : undefined}
          key={label}
        >
          <span className="setup-step-dot">{index < step ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
          <span>{label}{index < step ? <span className="visually-hidden"> (done)</span> : null}</span>
        </li>
      ))}
    </ol>
  );
}

function SetupCard({ step, title, intro, children }: { step: number; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <main className="setup-screen">
      <section className="setup-card" aria-labelledby="setup-title">
        <BrandMark />
        <SetupProgress step={step} />
        <h1 id="setup-title">{title}</h1>
        <p className="setup-intro">{intro}</p>
        {children}
        <p className="setup-privacy">
          <LockKeyhole size={15} aria-hidden="true" />
          Google credentials stay encrypted on the server, never in this browser.
        </p>
      </section>
    </main>
  );
}

function CalendarSetup({
  authorizing,
  connectError,
  onConnect,
  onFamilySaving,
}: {
  authorizing: boolean;
  connectError: string | null;
  onConnect: () => void;
  onFamilySaving: () => void;
}) {
  const { user } = useAuth();
  const { connection, state, error, refresh } = useGoogleCalendar();

  if (!connection?.connected) {
    const message = connectError ?? (state === "error" ? error ?? "Google Calendar couldn’t be checked." : null);
    return (
      <SetupCard
        step={0}
        title="Connect Google Calendar"
        intro={<>
          {user?.email ? <>Signed in as <strong>{user.email}</strong>. </> : null}
          The family calendar lives in Google, so it’s on everyone’s phones and watches too.
          Google will ask you to allow calendar access.
        </>}
      >
        {message ? <p className="settings-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{message}</p> : null}
        <button className="btn btn-lg" disabled={authorizing} onClick={onConnect} type="button">
          {authorizing ? "Opening Google…" : message ? "Try again" : "Continue with Google"}
          {authorizing ? null : <ExternalLink size={16} aria-hidden="true" />}
        </button>
        {state === "error" ? (
          <button className="btn btn-ghost" onClick={() => void refresh()} type="button">
            <RotateCw size={16} aria-hidden="true" />Check again
          </button>
        ) : null}
      </SetupCard>
    );
  }

  if (connection.canManageCalendars === false) {
    return (
      <SetupCard
        step={0}
        title="Connect your Google account"
        intro="Another adult connected Google Calendar but hasn’t chosen the family calendar yet. Connect your own Google account to choose it, or ask them to finish setup."
      >
        <button className="btn btn-lg" disabled={authorizing} onClick={onConnect} type="button">
          {authorizing ? "Opening Google…" : "Continue with Google"}
        </button>
      </SetupCard>
    );
  }

  return (
    <SetupCard
      step={1}
      title="Which calendar should the family share?"
      intro="New events from Homebase go here, and everyone sees it. You can add more calendars next."
    >
      <FamilyCalendarPicker onSaving={onFamilySaving} />
    </SetupCard>
  );
}
