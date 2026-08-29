import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "../household/HouseholdContext";
import { CalendarPage } from "./CalendarPage";

const { calendarEvents, createEvent, refreshEvents } = vi.hoisted(() => ({
  calendarEvents: [] as Array<Record<string, unknown>>,
  createEvent: vi.fn(async () => ({ event: { id: "event-1", start: {}, end: {} } })),
  refreshEvents: vi.fn(),
}));

vi.mock("../../integrations/googleCalendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../integrations/googleCalendar")>()),
  createGoogleCalendarEvent: createEvent,
}));

vi.mock("./calendarEvents", () => ({
  useGoogleCalendarEvents: () => ({
    events: calendarEvents,
    state: "ready",
    error: null,
    refresh: refreshEvents,
  }),
}));

function renderPage() {
  return render(
    <AuthContext.Provider value={{ status: "signedIn", user: null, signInWithGoogle: vi.fn(), signOut: vi.fn() }}>
      <HouseholdContext.Provider value={{
        state: "ready",
        household: { id: "household-1", name: "Example household", timezone: "Australia/Sydney", role: "owner", weatherLocation: null },
        profiles: [{ id: "profile-1", householdId: "household-1", linkedUserId: null, kind: "child", name: "Sam", colour: "#705a9f" }],
        invitations: [],
        error: null,
        createProfile: vi.fn(), updateProfile: vi.fn(), deleteProfile: vi.fn(), inviteAdult: vi.fn(), revokeInvitation: vi.fn(), updateWeatherLocation: vi.fn(), refresh: vi.fn(),
      }}>
        <CalendarPage />
      </HouseholdContext.Provider>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  calendarEvents.splice(0);
  createEvent.mockClear();
  refreshEvents.mockClear();
});

describe("CalendarPage", () => {
  it("keeps viewport controls separate from the calendar content", () => {
    const { container } = renderPage();
    const toolbar = screen.getByRole("toolbar", { name: "Calendar controls" });
    const dayPicker = screen.getByRole("region", { name: "Day picker" });
    const header = container.querySelector<HTMLElement>(".calendar-header-scroll");
    const body = container.querySelector<HTMLElement>(".calendar-canvas-scroll");

    expect(toolbar).toBeInTheDocument();
    expect(dayPicker).toContainElement(screen.getByRole("group", { name: "Select day" }));
    expect(toolbar.closest(".calendar-view-panel")).toBeNull();
    expect(header).not.toBeNull();
    expect(body).not.toBeNull();
  });

  it("writes a Google event with household profile assignments", async () => {
    const user = userEvent.setup();
    renderPage();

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

  it("pins multi-day events to the top of each day and shows their progress", async () => {
    const user = userEvent.setup();
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate(),
    ).padStart(2, "0")}`;
    calendarEvents.push(
      {
        id: "ordinary-event",
        sourceId: "ordinary-event",
        title: "Breakfast",
        date,
        start: "8:00 am",
        end: "9:00 am",
        profiles: [],
        allDay: false,
      },
      {
        id: "holiday:today",
        sourceId: "holiday",
        title: "Family holiday",
        date,
        start: "12:00 am",
        end: "12:00 am",
        profiles: [],
        allDay: false,
        multiDayIndex: 2,
        multiDayTotal: 3,
      },
    );
    renderPage();

    expect(screen.getByRole("button", { name: "Family holiday, day 2 of 3" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Month" }));
    const todayLabel = new Intl.DateTimeFormat("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(today);
    const cell = screen.getByRole("gridcell", { name: todayLabel });
    expect(within(cell).getByLabelText("Family holiday, day 2 of 3")).toHaveTextContent("2/3");
    const renderedEvents = cell.querySelectorAll(".month-event");
    expect(renderedEvents[0]).toHaveTextContent("Family holiday");
    expect(renderedEvents[1]).toHaveTextContent("Breakfast");
  });

  it("renders unassigned events once in a separate Household day column", () => {
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate(),
    ).padStart(2, "0")}`;
    calendarEvents.push(
      {
        id: "household-breakfast",
        sourceId: "household-breakfast",
        title: "Household breakfast",
        date,
        start: "8:00 am",
        end: "9:00 am",
        profiles: [],
        allDay: false,
      },
      {
        id: "sam-training",
        sourceId: "sam-training",
        title: "Sam training",
        date,
        start: "10:00 am",
        end: "11:00 am",
        profiles: ["profile-1"],
        allDay: false,
      },
    );

    renderPage();

    expect(screen.getByText("Household")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Household breakfast, 8:00 am to 9:00 am" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Sam training, 10:00 am to 11:00 am" })).toHaveLength(1);
  });

  it("omits the Household day column when every event is assigned", () => {
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate(),
    ).padStart(2, "0")}`;
    calendarEvents.push({
      id: "sam-training",
      sourceId: "sam-training",
      title: "Sam training",
      date,
      start: "10:00 am",
      end: "11:00 am",
      profiles: ["profile-1"],
      allDay: false,
    });

    renderPage();

    expect(screen.queryByText("Household")).not.toBeInTheDocument();
  });
});
