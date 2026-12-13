import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "../household/HouseholdContext";
import type { HouseholdContextValue } from "../household/HouseholdContext";
import { CalendarListPanel } from "./CalendarListPanel";
import { GoogleAccountPanel } from "./GoogleAccountPanel";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import type { CalendarConnectionState } from "./GoogleCalendarContext";
import { PhoneOptionsPanel } from "./PhoneOptionsPanel";

const invokeCalendar = vi.fn(async () => ({}));
vi.mock("../../integrations/googleCalendar", () => ({
  invokeCalendar: (...args: unknown[]) => invokeCalendar(...(args as [])),
}));

const actions = {
  connect: vi.fn(async () => undefined),
  createCalendar: vi.fn(async () => undefined),
  disconnect: vi.fn(async () => undefined),
  refresh: vi.fn(async () => undefined),
  selectDefault: vi.fn(async () => undefined),
  setOptions: vi.fn(async () => undefined),
};

const household = {
  state: "ready",
  household: { id: "household-1", name: "Example", timezone: "Australia/Sydney", role: "owner", weatherLocation: null },
  profiles: [
    { id: "sam", householdId: "household-1", linkedUserId: null, kind: "child", name: "Sam", colour: "#705a9f" },
    { id: "alex", householdId: "household-1", linkedUserId: null, kind: "adult", name: "Alex", colour: "#2f7cf6" },
  ],
  invitations: [],
  error: null,
} as unknown as HouseholdContextValue;

const status: GoogleCalendarStatus = {
  connected: true,
  canManageCalendars: true,
  email: "alex@example.com",
  defaultCalendarId: "family",
  calendars: [
    { id: "alex", summary: "Alex", accessRole: "owner", primary: true },
    { id: "family", summary: "Family", accessRole: "owner", primary: false },
    { id: "work", summary: "Work", accessRole: "writer", primary: false },
    { id: "school", summary: "School", accessRole: "reader", primary: false },
  ],
  sources: [
    { id: "family", summary: "Family", accessRole: "owner", primary: false, profileIds: [], ownedConnection: true },
    { id: "school", summary: "School", accessRole: "reader", primary: false, profileIds: ["sam"], ownedConnection: true },
    { id: "work", summary: "Work", accessRole: "writer", primary: false, profileIds: [], ownedConnection: true },
  ],
};

function renderPanels({
  connection = status,
  state = "ready",
  error = null,
}: { connection?: GoogleCalendarStatus | null; state?: CalendarConnectionState; error?: string | null } = {}) {
  return render(
    <AuthContext.Provider value={{ status: "signedIn", user: null, signInWithGoogle: vi.fn(), signOut: vi.fn() }}>
      <HouseholdContext.Provider value={household}>
        <GoogleCalendarContext.Provider value={{ state, connection, error, ...actions }}>
          <CalendarListPanel />
          <GoogleAccountPanel />
          <PhoneOptionsPanel />
        </GoogleCalendarContext.Provider>
      </HouseholdContext.Provider>
    </AuthContext.Provider>,
  );
}

describe("Calendar settings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists the family calendar first and says where new events go", () => {
    renderPanels();
    const rows = screen.getAllByRole("button", { expanded: false });
    expect(rows[0]).toHaveAccessibleName(/Family.*new events go here/);
    expect(screen.getByRole("button", { name: /School.*View only/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Sam" })).toBeInTheDocument();
  });

  it("asks before switching the family calendar", async () => {
    const user = userEvent.setup();
    renderPanels();
    await user.click(screen.getByRole("button", { name: /^Work/ }));
    await user.click(screen.getByRole("button", { name: "Use for new events" }));
    expect(actions.selectDefault).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Use “Work” for new events?");
    await user.click(screen.getByRole("button", { name: "Use for new events" }));
    expect(actions.selectDefault).toHaveBeenCalledWith("work");
  });

  it("saves whose a calendar is and hides calendars", async () => {
    const user = userEvent.setup();
    renderPanels();
    await user.click(screen.getByRole("button", { name: /^School/ }));
    // View-only calendars can't become the family calendar.
    expect(screen.queryByRole("button", { name: "Use for new events" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Alex" }));
    expect(invokeCalendar).toHaveBeenCalledWith("setSource", { householdId: "household-1", calendarId: "school", selected: true, profileIds: ["sam", "alex"] });
    await user.click(screen.getByRole("button", { name: "Hide from Homebase" }));
    expect(invokeCalendar).toHaveBeenLastCalledWith("setSource", { householdId: "household-1", calendarId: "school", selected: false, profileIds: [] });
    await waitFor(() => expect(actions.refresh).toHaveBeenCalledTimes(2));
  });

  it("adds calendars with the same checklist as setup", async () => {
    const user = userEvent.setup();
    renderPanels();
    await user.click(screen.getByRole("button", { name: "Add a calendar" }));
    await user.click(screen.getByRole("checkbox", { name: /Alex/ }));
    await user.click(screen.getByRole("button", { name: "Show in Homebase" }));
    expect(invokeCalendar).toHaveBeenCalledWith("setSource", { householdId: "household-1", calendarId: "alex", selected: true, profileIds: [] });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add a calendar" })).toBeInTheDocument());
  });

  it("spells out what disconnecting Google does before doing it", async () => {
    const user = userEvent.setup();
    renderPanels();
    expect(screen.getByText("Connected as alex@example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect Google" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing is deleted in Google");
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(actions.disconnect).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem("homebase:calendar-auto-connect")).toBe("1");
  });

  it("puts Reconnect first when Google needs attention", async () => {
    const user = userEvent.setup();
    renderPanels({ state: "error", connection: null, error: "Google Calendar status could not be loaded." });
    expect(screen.getByText("Google Calendar needs attention")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Connect Google/ }));
    expect(actions.connect).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(actions.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps phone and watch options as switches", async () => {
    const user = userEvent.setup();
    renderPanels();
    await user.click(screen.getByRole("switch", { name: "Show tasks on phones" }));
    expect(actions.setOptions).toHaveBeenCalledWith({ taskMirror: true });
    await user.click(screen.getByRole("switch", { name: "Colour events by person" }));
    expect(actions.setOptions).toHaveBeenCalledWith({ colourByPerson: true });
  });
});
