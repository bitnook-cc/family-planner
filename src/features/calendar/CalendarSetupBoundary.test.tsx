import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { AuthContext } from "../auth/AuthContext";
import { CalendarReplicaContext } from "./CalendarReplicaContext";
import type { CalendarReplicaState } from "./CalendarReplicaContext";
import { CalendarSetupBoundary } from "./CalendarSetupBoundary";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import { resetGoogleReturn } from "./googleReturn";

function renderBoundary({
  defaultCalendarId,
  state = "ready",
  includeConnection = true,
  replicaState = "ready",
  hasReplica = true,
  reconnectNeeded = false,
  connect = vi.fn(async () => undefined),
}: {
  defaultCalendarId?: string;
  state?: "idle" | "loading" | "ready" | "error";
  includeConnection?: boolean;
  replicaState?: CalendarReplicaState;
  hasReplica?: boolean;
  reconnectNeeded?: boolean;
  connect?: () => Promise<void>;
} = {}) {
  return render(
    <AuthContext.Provider
      value={{
        status: "signedIn",
        user: null,
        signInWithGoogle: vi.fn(async () => undefined),
        signOut: vi.fn(async () => undefined),
      }}
    >
      <GoogleCalendarContext.Provider
        value={{
          state,
          connection: includeConnection ? {
            connected: true,
            email: "adult@example.com",
            calendars: [
              {
                id: "family",
                summary: "Family",
                accessRole: "owner",
                primary: false,
              },
            ],
            defaultCalendarId,
          } : null,
          error: null,
          connect,
          createCalendar: vi.fn(async () => undefined),
          disconnect: vi.fn(async () => undefined),
          refresh: vi.fn(async () => undefined),
          selectDefault: vi.fn(async () => undefined),
          setOptions: vi.fn(async () => undefined),
        }}
      >
        <CalendarReplicaContext.Provider value={{
          state: replicaState,
          snapshot: null,
          hasReplica,
          error: null,
          reconnectNeeded,
          ensureRange: vi.fn(async () => undefined),
          refresh: vi.fn(async () => undefined),
        }}>
          <CalendarSetupBoundary>
            <h1>Planner dashboard</h1>
          </CalendarSetupBoundary>
        </CalendarReplicaContext.Provider>
      </GoogleCalendarContext.Provider>
    </AuthContext.Provider>,
  );
}

const replica = {
  state: "ready" as const,
  snapshot: null,
  hasReplica: true,
  error: null,
  reconnectNeeded: false,
  ensureRange: vi.fn(async () => undefined),
  refresh: vi.fn(async () => undefined),
};

/** A stateful calendar provider, so choosing a calendar moves setup along. */
function LiveSetup({ initial, connect = vi.fn(async () => undefined) }: { initial: GoogleCalendarStatus; connect?: () => Promise<void> }) {
  const [connection, setConnection] = useState(initial);
  return (
    <AuthContext.Provider value={{ status: "signedIn", user: null, signInWithGoogle: vi.fn(), signOut: vi.fn() }}>
      <GoogleCalendarContext.Provider
        value={{
          state: "ready",
          connection,
          error: null,
          connect,
          createCalendar: vi.fn(async (summary: string) => {
            setConnection((current) => ({
              ...current,
              calendars: [...current.calendars, { id: "created", summary, accessRole: "owner", primary: false }],
              defaultCalendarId: "created",
            }));
          }),
          disconnect: vi.fn(async () => undefined),
          refresh: vi.fn(async () => undefined),
          selectDefault: vi.fn(async (calendarId: string) => {
            setConnection((current) => ({ ...current, defaultCalendarId: calendarId }));
          }),
          setOptions: vi.fn(async () => undefined),
        }}
      >
        <CalendarReplicaContext.Provider value={replica}>
          <CalendarSetupBoundary>
            <h1>Planner dashboard</h1>
          </CalendarSetupBoundary>
        </CalendarReplicaContext.Provider>
      </GoogleCalendarContext.Provider>
    </AuthContext.Provider>
  );
}

const adultCalendars: GoogleCalendarStatus = {
  connected: true,
  email: "adult@example.com",
  canManageCalendars: true,
  calendars: [
    { id: "me", summary: "Alex", accessRole: "owner", primary: true },
    { id: "school", summary: "School", accessRole: "reader", primary: false },
  ],
};

describe("CalendarSetupBoundary", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetGoogleReturn();
    window.history.replaceState(null, "", "/");
  });

  it("goes straight on to Google once after sign-in, and waits for a tap after that", async () => {
    const connect = vi.fn(async () => undefined);
    const { unmount } = render(<LiveSetup connect={connect} initial={{ connected: false, calendars: [] }} />);

    expect(screen.getByRole("heading", { name: "Connect Google Calendar" })).toBeInTheDocument();
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    unmount();

    render(<LiveSetup connect={connect} initial={{ connected: false, calendars: [] }} />);
    await userEvent.click(screen.getByRole("button", { name: /Continue with Google/ }));
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("explains a cancelled Google screen instead of reopening it", () => {
    window.history.replaceState(null, "", "/?google=error&reason=consent_denied");
    const connect = vi.fn(async () => undefined);
    render(<LiveSetup connect={connect} initial={{ connected: false, calendars: [] }} />);

    expect(screen.getByRole("alert")).toHaveTextContent("access was cancelled");
    expect(screen.getByRole("button", { name: /Try again/ })).toBeInTheDocument();
    expect(connect).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("recommends creating a family calendar, then offers the others with their people", async () => {
    const user = userEvent.setup();
    render(<LiveSetup initial={adultCalendars} />);

    expect(screen.getByRole("heading", { name: "Which calendar should the family share?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Create a new calendar/ })).toBeChecked();
    expect(screen.getByText("Your personal calendar")).toBeInTheDocument();
    // View-only calendars can't hold the family's events.
    expect(screen.queryByRole("radio", { name: /School/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Show other calendars too?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /School/ }));
    expect(screen.getByText("Whose calendar is it?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });

  it("preselects an existing calendar that already looks like the family's", () => {
    render(<LiveSetup initial={{
      ...adultCalendars,
      calendars: [...adultCalendars.calendars, { id: "fam", summary: "Smith Family", accessRole: "writer", primary: false }],
    }} />);

    expect(screen.getByRole("radio", { name: /Smith Family/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Smith Family/ })).toHaveAccessibleName(/Recommended/);
  });

  it("holds a signed-in adult in setup until a default calendar is selected", () => {
    renderBoundary();

    expect(screen.getByRole("heading", { name: "Which calendar should the family share?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
  });

  it("opens the planner once the selected calendar is ready", () => {
    renderBoundary({ defaultCalendarId: "family" });

    expect(screen.getByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });

  it("shows a startup spinner while the saved calendar connection is loading", () => {
    renderBoundary({ state: "loading", includeConnection: false });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your homebase…");
    expect(screen.queryByRole("heading", { name: "Which calendar should the family share?" }))
      .not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
  });

  it("keeps the startup spinner visible until the initial event replica is available", () => {
    renderBoundary({
      defaultCalendarId: "family",
      replicaState: "loading",
      hasReplica: false,
    });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your homebase…");
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
  });

  it("keeps the planner visible during a later connection refresh", () => {
    renderBoundary({ defaultCalendarId: "family", state: "loading" });

    expect(screen.getByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });

  it("offers to reconnect straight away when Google access has expired", async () => {
    const connect = vi.fn(async () => undefined);
    renderBoundary({ defaultCalendarId: "family", replicaState: "error", hasReplica: false, reconnectNeeded: true, connect });

    expect(screen.getByRole("heading", { name: "Reconnect Google Calendar" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reconnect Google Calendar" }));
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("lets the family carry on without the calendar for now", async () => {
    renderBoundary({ defaultCalendarId: "family", replicaState: "error", hasReplica: false, reconnectNeeded: true });

    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.getByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });
});
