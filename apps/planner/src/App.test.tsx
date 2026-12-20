import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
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
          <ShoppingProvider>
            <App />
          </ShoppingProvider>
        </ResponsibilitiesProvider>
      </HouseholdProvider>
    </MemoryRouter>,
  );
}

describe("Homebase", () => {
  it("shows Google Calendar content on the adaptive today dashboard", () => {
    renderApp();

    // The event that's on now leads the calendar widget.
    expect(screen.getByRole("link", { name: /^Now.*: Family planning session$/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Calendar" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /^To do/ })).toBeInTheDocument();
    // Shopping is just a count and an add button on the dashboard.
    expect(screen.getByRole("link", { name: /^Shopping list, \d+ items? to buy$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to shopping" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Arrange dashboard" })).not.toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Calendars" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Google account" })).toBeInTheDocument();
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

  it("creates a repeating task with an alert instead of a separate reminder", async () => {
    const user = userEvent.setup();
    renderApp("/reminders");

    expect(screen.getByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Reminders" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add task" }));
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Leave for school");
    const alertSwitch = screen.getByRole("switch", { name: "Alert on the wall and phones" });
    expect(alertSwitch).toBeDisabled();
    await user.type(screen.getByLabelText("Time"), "08:00");
    await user.click(alertSwitch);
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeats" }), "weekdays");
    await user.click(screen.getByRole("button", { name: "Save task" }));

    const row = screen.getByRole("button", { name: "Edit Leave for school" });
    expect(row).toHaveTextContent("Weekdays · 8:00 am");
    expect(row.querySelector("[data-alert]")).not.toBeNull();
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

  it("files a new shopping item under a guessed category", async () => {
    const user = userEvent.setup();
    renderApp("/shopping");

    await user.type(screen.getByRole("combobox", { name: "New shopping item" }), "Frozen peas");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByRole("heading", { level: 3, name: /Frozen/ })).toBeInTheDocument();
  });

  it("focuses the add bar from the home-screen shortcut", () => {
    renderApp("/shopping?add=1");
    expect(screen.getByRole("combobox", { name: "New shopping item" })).toHaveFocus();
  });

  it("adds shared text to shopping after a checklist preview", async () => {
    const user = userEvent.setup();
    renderApp(`/share?title=Pancakes&text=${encodeURIComponent(["- 2 x oat milk", "- 500g flour", "- glitter"].join("\n"))}`);

    expect(screen.getByText("500 g · Pantry")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /glitter/ }));
    await user.click(screen.getByRole("button", { name: "Add 2 items to shopping" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Shopping" })).toBeInTheDocument();
    expect(screen.getByText("oat milk")).toBeInTheDocument();
    expect(screen.getByText("flour")).toBeInTheDocument();
    expect(screen.queryByText("glitter")).not.toBeInTheDocument();
  });

  it("offers a single shared line as a task", async () => {
    const user = userEvent.setup();
    renderApp(`/share?text=${encodeURIComponent("Book the dentist")}`);

    await user.click(screen.getByRole("button", { name: "Add as task" }));
    expect(await screen.findByRole("dialog", { name: /task/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("Book the dentist");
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

  it("gives phones four tabs around Add and a simple Today list", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width: 599px"), media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
    try {
      renderApp();
      const nav = within(screen.getByRole("navigation", { name: "Primary navigation" }));
      expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Today", "Calendar", "Tasks", "Shopping"]);
      // Add sits in the bar, between Calendar and Tasks.
      expect(nav.getByRole("button", { name: "Quick add" })).toBeInTheDocument();
      // Meals and Settings move to Today's header; there's no board to customize.
      const more = within(screen.getByRole("navigation", { name: "More" }));
      expect(more.getByRole("link", { name: "Meals" })).toHaveAttribute("href", "/meals");
      expect(more.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
      expect(screen.getByRole("heading", { level: 2, name: "Calendar" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Meals" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /^Shopping list, \d+ items? to buy$/ })).toBeInTheDocument();
      await user.click(nav.getByRole("button", { name: "Quick add" }));
      expect(screen.getByRole("dialog", { name: "Quick add" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
