import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { App } from "./App";

function renderApp(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App />
    </MemoryRouter>,
  );
}

describe("Family Planner", () => {
  it("shows the adaptive today dashboard", () => {
    renderApp();

    expect(screen.getByRole("heading", { level: 2, name: "Soccer training" })).toBeInTheDocument();
    expect(screen.getByText("Leave by")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByLabelText("Anna, Max").querySelectorAll(".profile-avatar")).toHaveLength(2);
  });

  it("switches between day, week, and month calendar views", async () => {
    const user = userEvent.setup();
    renderApp("/calendar");

    expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Monday, 17 August" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("School drop-off, 8:30 am to 9:00 am")[0]).toHaveStyle({
      top: "160px",
    });

    await user.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByRole("region", { name: "Weekly calendar" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "17–23 August" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getByRole("region", { name: "Monthly calendar" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "August 2026" })).toBeInTheDocument();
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
