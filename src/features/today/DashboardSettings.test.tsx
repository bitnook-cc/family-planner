import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { DashboardSettings } from "./DashboardSettings";
import { loadLayout } from "./dashboardLayout";

describe("DashboardSettings", () => {
  beforeEach(() => localStorage.clear());

  it("arranges each orientation's layout and warns when a widget has no room", async () => {
    const user = userEvent.setup();
    render(<DashboardSettings />);
    await user.click(screen.getByRole("button", { name: "Portrait" }));
    expect(screen.getByRole("img", { name: "Portrait dashboard preview" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Move Shopping earlier" }));
    expect(loadLayout("portrait").map((placement) => placement.id)).toEqual(["calendar", "shopping", "tasks"]);

    await user.click(screen.getByRole("button", { name: "Calendar size, 2 by 4" }));
    await user.click(within(screen.getByRole("group", { name: "Calendar size" })).getByRole("button", { name: "4 by 4" }));
    expect(screen.getByRole("status")).toHaveTextContent("No room for Shopping and To do");

    await user.click(screen.getByRole("switch", { name: "Show To do" }));
    expect(loadLayout("portrait").find((placement) => placement.id === "tasks")?.hidden).toBe(true);

    await user.click(screen.getByRole("button", { name: "Reset portrait layout" }));
    expect(loadLayout("portrait").map((placement) => placement.id)).toEqual(["calendar", "tasks", "shopping"]);
    // Landscape was never touched.
    expect(loadLayout("landscape")[0]).toMatchObject({ id: "calendar", w: 2, h: 4 });
  });
});
