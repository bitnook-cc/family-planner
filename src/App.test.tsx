import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";

vi.mock("./features/calendar/calendarEvents", () => ({
  useGoogleCalendarEvents: () => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate(),
    ).padStart(2, "0")}`;
    return {
      state: "ready",
      error: null,
      events: [
        {
          id: "google-event-1",
          sourceId: "google-event-1",
          title: "Family planning session",
          date,
          start: "8:30 am",
          end: "9:00 am",
          profiles: ["family"],
          allDay: false,
        },
      ],
    };
  },
}));

function renderApp(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <HouseholdProvider>
        <ResponsibilitiesProvider>
          <App />
        </ResponsibilitiesProvider>
      </HouseholdProvider>
    </MemoryRouter>,
  );
}

describe("Family Planner", () => {
  it("shows Google Calendar content on the adaptive today dashboard", () => {
    renderApp();

    expect(
      screen.getByRole("heading", { level: 2, name: "Family planning session" }),
    ).toBeInTheDocument();
    expect(screen.getByText("From Google Calendar")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign out/i })).not.toBeInTheDocument();
  });

  it("switches between dynamic day, week, and month calendar views", async () => {
    const user = userEvent.setup();
    renderApp("/calendar");

    const todayLabel = new Intl.DateTimeFormat("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());
    expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: todayLabel })).toBeInTheDocument();
    expect(screen.getAllByLabelText("Family planning session, 8:30 am to 9:00 am")).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByRole("region", { name: "Weekly calendar" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Month" }));
    const monthLabel = new Intl.DateTimeFormat("en-AU", {
      month: "long",
      year: "numeric",
    }).format(new Date());
    expect(screen.getByRole("region", { name: "Monthly calendar" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: monthLabel })).toBeInTheDocument();
  });

  it("keeps account controls in Settings", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Google Calendar connection" })).toBeInTheDocument();
  });

  it("navigates to tasks and completes a task", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("link", { name: "Tasks" }));

    expect(screen.getByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: "Complete: Take bins out" });
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");
  });

  it("creates an assigned recurring task", async () => {
    const user = userEvent.setup();
    renderApp("/tasks");

    await user.click(screen.getByRole("button", { name: "Add task" }));
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Feed the cat");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeats" }), "daily");
    await user.click(screen.getByRole("checkbox", { name: "Max" }));
    await user.click(screen.getByRole("button", { name: "Save task" }));

    expect(screen.getByText("Feed the cat")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Complete: Feed the cat" })).toBeInTheDocument();
  });

  it("creates a recurring checklist and completes a new item", async () => {
    const user = userEvent.setup();
    renderApp("/checklists");

    await user.click(screen.getByRole("button", { name: "Add checklist" }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Bedtime");
    await user.click(screen.getByRole("button", { name: "Save checklist" }));

    const bedtimeSection = screen.getByRole("heading", { name: "Bedtime" }).closest("section");
    expect(bedtimeSection).not.toBeNull();
    await user.click(within(bedtimeSection!).getByRole("button", { name: "Add item" }));
    await user.type(screen.getByRole("textbox", { name: "Item" }), "Brush teeth");
    await user.click(screen.getByRole("button", { name: "Save item" }));

    expect(screen.getByRole("heading", { name: "Bedtime" })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: "Complete: Brush teeth" });
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");
  });

  it("adds a shopping item", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.type(screen.getByRole("combobox", { name: "New shopping item" }), "Oats");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByText("Oats")).toBeInTheDocument();
  });

  it("suggests a previously completed shopping item", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.click(screen.getByRole("checkbox", { name: "Complete: Milk" }));
    const input = screen.getByRole("combobox", { name: "New shopping item" });
    await user.type(input, "mi");

    const suggestion = await screen.findByRole("option", { name: /Milk/ });
    expect(suggestion).toHaveTextContent("Previously bought");

    await user.keyboard("{Enter}");
    expect(input).toHaveValue("Milk");
    expect(input).toHaveAttribute("aria-expanded", "false");

    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getAllByText("Milk")).toHaveLength(2);
  });
});
