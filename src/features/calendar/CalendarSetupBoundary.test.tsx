import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { CalendarSetupBoundary } from "./CalendarSetupBoundary";
import { GoogleCalendarContext } from "./GoogleCalendarContext";

function renderBoundary(defaultCalendarId?: string) {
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
          state: "ready",
          connection: {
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
          },
          error: null,
          connect: vi.fn(async () => undefined),
          createCalendar: vi.fn(async () => undefined),
          refresh: vi.fn(async () => undefined),
          selectDefault: vi.fn(async () => undefined),
        }}
      >
        <CalendarSetupBoundary>
          <h1>Planner dashboard</h1>
        </CalendarSetupBoundary>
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
    renderBoundary("family");

    expect(screen.getByRole("heading", { name: "Planner dashboard" })).toBeInTheDocument();
  });
});
