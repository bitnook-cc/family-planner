import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "../household/HouseholdContext";
import { CalendarPage } from "./CalendarPage";

const { createEvent, refreshEvents } = vi.hoisted(() => ({
  createEvent: vi.fn(async () => ({ event: { id: "event-1", start: {}, end: {} } })),
  refreshEvents: vi.fn(),
}));

vi.mock("../../integrations/googleCalendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../integrations/googleCalendar")>()),
  createGoogleCalendarEvent: createEvent,
}));

vi.mock("./calendarEvents", () => ({
  useGoogleCalendarEvents: () => ({
    events: [],
    state: "ready",
    error: null,
    refresh: refreshEvents,
  }),
}));

describe("CalendarPage event creation", () => {
  it("writes a Google event with household profile assignments", async () => {
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={{ status: "signedIn", user: null, signInWithGoogle: vi.fn(), signOut: vi.fn() }}>
        <HouseholdContext.Provider value={{
          state: "ready",
          household: { id: "household-1", name: "Example household", timezone: "Australia/Sydney", role: "owner" },
          profiles: [{ id: "profile-1", householdId: "household-1", linkedUserId: null, kind: "child", name: "Sam", colour: "#705a9f" }],
          invitations: [],
          error: null,
          createProfile: vi.fn(), updateProfile: vi.fn(), deleteProfile: vi.fn(), inviteAdult: vi.fn(), revokeInvitation: vi.fn(), refresh: vi.fn(),
        }}>
          <CalendarPage />
        </HouseholdContext.Provider>
      </AuthContext.Provider>,
    );

    await user.click(screen.getByRole("button", { name: "Add event" }));
    const dialog = screen.getByRole("dialog", { name: "Create calendar event" });
    await user.type(screen.getByLabelText("Title"), "School pickup");
    await user.click(within(dialog).getByRole("checkbox", { name: "Sam" }));
    await user.click(screen.getByRole("button", { name: "Add to calendar" }));

    expect(createEvent).toHaveBeenCalledWith(
      "household-1",
      expect.objectContaining({ summary: "School pickup", profileIds: ["profile-1"], allDay: false }),
    );
    expect(refreshEvents).toHaveBeenCalledOnce();
  });
});
