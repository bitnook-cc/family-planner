import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleCalendarStatus } from "../../integrations/googleCalendar";
import { AuthContext } from "../auth/AuthContext";
import { CalendarConnectionPanel } from "./CalendarConnectionPanel";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import type { CalendarConnectionState } from "./GoogleCalendarContext";

const calendarActions = {
  connect: vi.fn(async () => undefined),
  createCalendar: vi.fn(async () => undefined),
  disconnect: vi.fn(async () => undefined),
  refresh: vi.fn(async () => undefined),
  selectDefault: vi.fn(async () => undefined),
  setOptions: vi.fn(async () => undefined),
};

const initialStatus = {
  connected: true,
  email: "adult@example.com",
  calendars: [
    { id: "primary", summary: "Adult", accessRole: "owner" as const, primary: true },
    { id: "family", summary: "Family", accessRole: "writer" as const, primary: false },
    { id: "school", summary: "School", accessRole: "reader" as const, primary: false },
  ],
  defaultCalendarId: "primary",
};

function renderPanel({
  state = "ready",
  connection = initialStatus,
  error = null,
  variant = "settings",
}: {
  state?: CalendarConnectionState;
  connection?: GoogleCalendarStatus | null;
  error?: string | null;
  variant?: "setup" | "settings";
} = {}) {
  return render(
    <AuthContext.Provider
      value={{
        status: "signedIn",
        user: null,
        signInWithGoogle: async () => undefined,
        signOut: async () => undefined,
      }}
    >
      <GoogleCalendarContext.Provider
        value={{
          state,
          connection,
          error,
          ...calendarActions,
        }}
      >
        <CalendarConnectionPanel variant={variant} />
      </GoogleCalendarContext.Provider>
    </AuthContext.Provider>,
  );
}

describe("CalendarConnectionPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("selects an existing writable calendar", async () => {
    const user = userEvent.setup();
    renderPanel();

    const select = screen.getByLabelText("Shared default calendar");
    expect(screen.queryByRole("option", { name: "School" })).not.toBeInTheDocument();
    await user.selectOptions(select, "family");

    expect(calendarActions.selectDefault).toHaveBeenCalledWith("family");
  });

  it("creates a new calendar and makes it the default", async () => {
    const user = userEvent.setup();
    renderPanel();

    const input = screen.getByLabelText("Or create a new calendar");
    await user.type(input, "New family");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(calendarActions.createCalendar).toHaveBeenCalledWith("New family");
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("offers reconnect, retry, and safe removal when status is unavailable", async () => {
    const user = userEvent.setup();
    renderPanel({
      state: "error",
      connection: null,
      error: "Google Calendar status could not be loaded.",
      variant: "setup",
    });

    await user.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(calendarActions.connect).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(calendarActions.refresh).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Remove calendar" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No Google calendars are deleted");
    await user.click(screen.getByRole("button", { name: "Remove from Homebase" }));

    await waitFor(() => expect(calendarActions.disconnect).toHaveBeenCalledTimes(1));
  });

  it("offers opt-in phone and watch options", async () => {
    const user = userEvent.setup();
    renderPanel();

    const mirror = screen.getByRole("switch", { name: "Show tasks on phones" });
    expect(mirror).toHaveAttribute("aria-checked", "false");
    await user.click(mirror);
    expect(calendarActions.setOptions).toHaveBeenCalledWith({ taskMirror: true });

    await user.click(screen.getByRole("switch", { name: "Colour events by person" }));
    expect(calendarActions.setOptions).toHaveBeenCalledWith({ colourByPerson: true });
    await user.click(screen.getByRole("switch", { name: "Invite assigned adults" }));
    expect(calendarActions.setOptions).toHaveBeenCalledWith({ inviteLinkedAdults: true });
  });

  it("links to sharing settings once tasks are on phones", () => {
    renderPanel({
      connection: {
        ...initialStatus,
        options: {
          taskMirror: true,
          mirrorCalendarUrl: "https://calendar.google.com/calendar/u/0/r/settings/calendar/abc",
          colourByPerson: false,
          inviteLinkedAdults: false,
        },
      },
    });

    expect(screen.getByRole("switch", { name: "Show tasks on phones" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("link", { name: "open its sharing settings" }))
      .toHaveAttribute("href", "https://calendar.google.com/calendar/u/0/r/settings/calendar/abc");
  });

  it("keeps the setup flow free of optional switches", () => {
    renderPanel({ variant: "setup" });
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});
