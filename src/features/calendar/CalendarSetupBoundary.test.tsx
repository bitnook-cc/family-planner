import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { CalendarReplicaContext } from "./CalendarReplicaContext";
import type { CalendarReplicaState } from "./CalendarReplicaContext";
import { CalendarSetupBoundary } from "./CalendarSetupBoundary";
import { GoogleCalendarContext } from "./GoogleCalendarContext";

function renderBoundary({
  defaultCalendarId,
  state = "ready",
  includeConnection = true,
  replicaState = "ready",
  hasReplica = true,
}: {
  defaultCalendarId?: string;
  state?: "idle" | "loading" | "ready" | "error";
  includeConnection?: boolean;
  replicaState?: CalendarReplicaState;
  hasReplica?: boolean;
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
          connect: vi.fn(async () => undefined),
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

describe("CalendarSetupBoundary", () => {
  it("holds a signed-in adult in setup until a default calendar is selected", () => {
    renderBoundary();

    expect(screen.getByRole("heading", { name: "Choose the family calendar" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planner dashboard" })).not.toBeInTheDocument();
  });

  it("opens the planner once the selected calendar is ready", () => {
    renderBoundary({ defaultCalendarId: "family" });

    expect(screen.getByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });

  it("shows a startup spinner while the saved calendar connection is loading", () => {
    renderBoundary({ state: "loading", includeConnection: false });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your homebase…");
    expect(screen.queryByRole("heading", { name: "Choose the family calendar" }))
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
});
