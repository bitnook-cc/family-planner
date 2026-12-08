import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "../household/HouseholdContext";
import { CalendarPage } from "./CalendarPage";
import { zonedParts } from "../../lib/time";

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

function renderPage(initialEntry = "/calendar") {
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
        <MemoryRouter initialEntries={[initialEntry]}><CalendarPage /></MemoryRouter>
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
    const householdSwitch = screen.getByRole("switch", { name: "Household view" });
    const summary = container.querySelector<HTMLElement>(".calendar-view-summary");
    const body = container.querySelector<HTMLElement>(".calendar-canvas-scroll");
    const stickyHeader = container.querySelector<HTMLElement>(".calendar-canvas-header");

    expect(toolbar).toBeInTheDocument();
    expect(dayPicker).toContainElement(screen.getByRole("group", { name: "Select day" }));
    expect(dayPicker).not.toContainElement(householdSwitch);
    expect(summary).toContainElement(householdSwitch);
    expect(toolbar.closest(".calendar-view-panel")).toBeNull();
    expect(body).not.toBeNull();
    expect(body).toContainElement(stickyHeader);
  });

  it("writes a Google event with household profile assignments", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Add event" }));
    const dialog = screen.getByRole("dialog", { name: "Create calendar event" });
    expect(within(dialog).getByRole("combobox", { name: "Location (optional)" })).toBeInTheDocument();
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
    const date = zonedParts(today, "Australia/Sydney").date;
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
      timeZone: "Australia/Sydney",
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

  it("renders Household first and can combine every event into that column", async () => {
    const user = userEvent.setup();
    const today = new Date();
    const date = zonedParts(today, "Australia/Sydney").date;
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
    const headings = [...document.querySelectorAll(".calendar-member-heading strong")]
      .map((heading) => heading.textContent);
    expect(headings).toEqual(["Household", "Sam"]);
    expect(screen.getAllByRole("button", { name: "Household breakfast, 8:00 am to 9:00 am" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Sam training, 10:00 am to 11:00 am" })).toHaveLength(1);

    const toggle = screen.getByRole("switch", { name: "Household view" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(document.querySelector(".calendar-page")).toHaveClass("calendar-household-mode");
    expect(document.querySelector(".calendar-view-panel")).toHaveClass("household-view");
    expect([...document.querySelectorAll(".calendar-member-heading strong")]
      .map((heading) => heading.textContent)).toEqual(["Household"]);
    expect(screen.getAllByRole("button", { name: "Household breakfast, 8:00 am to 9:00 am" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Sam training, 10:00 am to 11:00 am" })).toHaveLength(1);
  });

  it("omits the Household day column when every event is assigned", () => {
    const today = new Date();
    const date = zonedParts(today, "Australia/Sydney").date;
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

  it("opens event details from a deep link and does not reopen them after closing", async () => {
    const user = userEvent.setup();
    const date = zonedParts(new Date(), "Australia/Sydney").date;
    calendarEvents.push({
      id: "cal:dentist",
      sourceId: "dentist",
      title: "Dentist",
      date,
      start: "3:00 pm",
      end: "4:00 pm",
      location: "1 Smile St, Sydney",
      profiles: ["profile-1"],
      allDay: false,
      htmlLink: "https://calendar.google.com/event?eid=1",
    });
    renderPage(`/calendar?date=${date}&event=${encodeURIComponent("cal:dentist")}`);

    const dialog = await screen.findByRole("dialog", { name: "Event: Dentist" });
    expect(within(dialog).getByRole("link", { name: "1 Smile St, Sydney" }))
      .toHaveAttribute("href", expect.stringContaining("google.com/maps/dir/"));
    expect(within(dialog).getByText("Sam")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Open in Google Calendar/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Close event details" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for a second tap before deleting a writable event", async () => {
    const user = userEvent.setup();
    const date = zonedParts(new Date(), "Australia/Sydney").date;
    calendarEvents.push({
      id: "cal:swim",
      sourceId: "swim",
      title: "Swimming",
      date,
      start: "10:00 am",
      end: "11:00 am",
      profiles: ["profile-1"],
      allDay: false,
      sourceEvent: { id: "swim", calendarId: "cal", accessRole: "owner", start: {}, end: {} },
    });
    renderPage();

    await user.click(screen.getByRole("button", { name: "Swimming, 10:00 am to 11:00 am" }));
    const dialog = screen.getByRole("dialog", { name: "Event: Swimming" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(within(dialog).getByRole("button", { name: "Tap again to delete" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });
});
