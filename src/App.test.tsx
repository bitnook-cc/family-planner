import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
import { ReminderProvider } from "./features/reminders/ReminderProvider";
import { ShoppingProvider } from "./features/shopping/ShoppingProvider";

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
          <ReminderProvider>
            <ShoppingProvider>
              <App />
            </ShoppingProvider>
          </ReminderProvider>
        </ResponsibilitiesProvider>
      </HouseholdProvider>
    </MemoryRouter>,
  );
}

describe("Homebase", () => {
  it("shows Google Calendar content on the adaptive today dashboard", () => {
    renderApp();

    expect(
      screen.getByRole("heading", { level: 2, name: "Family planning session" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Happening now")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tomorrow" })).toBeInTheDocument();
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
    expect(screen.getAllByLabelText("Family planning session, 8:30 am to 9:00 am")).toHaveLength(1);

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
    expect(screen.queryByRole("heading", { name: "Picture mode" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Connect Google Photos/i)).not.toBeInTheDocument();
  });

  it("navigates to tasks and completes a task", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("link", { name: "Tasks" }));

    expect(screen.getByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: "Complete: Take bins out" });
    await user.click(checkbox);
    // The row stays put briefly (checked) so the list doesn't jump under the finger.
    expect(checkbox).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("checkbox", { name: "Mark incomplete: Take bins out" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("checkbox", { name: "Complete: Pack library book" })).not.toBeInTheDocument();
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

  it("creates a recurring task with a subtask and completes it", async () => {
    const user = userEvent.setup();
    renderApp("/tasks");

    await user.click(screen.getByRole("button", { name: "Add task" }));
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Bedtime");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeats" }), "daily");
    await user.click(screen.getByRole("button", { name: "Add subtask" }));
    await user.type(screen.getByRole("textbox", { name: "Subtask 1" }), "Brush teeth");
    await user.click(screen.getByRole("button", { name: "Save task" }));

    expect(screen.getByRole("heading", { name: "Bedtime" })).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", { name: "Complete: Brush teeth" });
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("checkbox", { name: "Mark incomplete: Brush teeth" })).toHaveAttribute("aria-checked", "true");
  });

  it("creates a recurring audible reminder", async () => {
    const user = userEvent.setup();
    renderApp("/reminders");

    await user.click(screen.getByRole("button", { name: "Add reminder" }));
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Leave for school");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeats" }), "weekdays");
    await user.click(screen.getByRole("button", { name: "Save reminder" }));

    expect(screen.getByRole("heading", { name: "Leave for school" })).toBeInTheDocument();
    expect(screen.getByText("Weekdays · 8:00 am")).toBeInTheDocument();
  });

  it("adds a shopping item", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.type(screen.getByRole("combobox", { name: "New shopping item" }), "Oats");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByText("Oats")).toBeInTheDocument();
  });

  it("adds and edits a categorised shopping item with details", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.click(screen.getByRole("button", { name: "Add with details" }));
    await user.type(screen.getByRole("textbox", { name: "Item" }), "Dish soap");
    await user.type(screen.getByRole("spinbutton", { name: "Quantity (optional)" }), "2");
    await user.type(screen.getByRole("combobox", { name: "Unit (optional)" }), "bottles");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "Household");
    await user.type(screen.getByRole("textbox", { name: "Note (optional)" }), "Lemon scent");
    await user.click(screen.getByRole("button", { name: "Save item" }));

    expect(screen.getByRole("heading", { level: 3, name: "Household" })).toBeInTheDocument();
    expect(screen.getByText("Dish soap")).toBeInTheDocument();
    expect(screen.getByText("2 bottles · Lemon scent")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit Dish soap" }));
    const quantity = screen.getByRole("spinbutton", { name: "Quantity (optional)" });
    await user.clear(quantity);
    await user.type(quantity, "3");
    await user.click(screen.getByRole("button", { name: "Save item" }));

    expect(screen.getByText("3 bottles · Lemon scent")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Complete: Dish soap" }));
    const input = screen.getByRole("combobox", { name: "New shopping item" });
    await user.type(input, "dish");
    expect(await screen.findByRole("option", { name: /Dish soap/ })).toHaveTextContent("Household · bottles");
    await user.keyboard("{Enter}");

    expect(input).toHaveValue("");
    expect(await screen.findAllByText("Dish soap")).toHaveLength(2);
    expect(screen.getByText("bottles · Lemon scent")).toBeInTheDocument();
  });

  it("suggests a previously completed shopping item", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.click(screen.getByRole("checkbox", { name: "Complete: Milk" }));
    const input = screen.getByRole("combobox", { name: "New shopping item" });
    await user.type(input, "mi");

    const suggestion = await screen.findByRole("option", { name: /Milk/ });
    expect(suggestion).toHaveTextContent("Dairy · litres");

    await user.keyboard("{Enter}");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("aria-expanded", "false");

    expect(await screen.findAllByText("Milk")).toHaveLength(2);
    expect(screen.getByText("litres")).toBeInTheDocument();
  });
  it("deletes a task from its editor with a two-step confirm and can undo", async () => {
    const user = userEvent.setup();
    renderApp("/tasks");

    await user.click(screen.getByRole("button", { name: "Edit Take bins out" }));
    const remove = screen.getByRole("button", { name: "Delete" });
    await user.click(remove);
    // The first tap only arms the button; the dialog stays open.
    expect(screen.getByRole("dialog", { name: "Edit task" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tap again to delete" }));

    expect(screen.queryByRole("checkbox", { name: "Complete: Take bins out" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("checkbox", { name: "Complete: Take bins out" })).toBeInTheDocument();
  });

  it("clears bought shopping items and can undo", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    expect(screen.getByRole("checkbox", { name: "Mark incomplete: Coffee beans" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("Coffee beans")).not.toBeInTheDocument();
    expect(screen.getByText("Cleared 1 item")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Coffee beans")).toBeInTheDocument();
  });
});
