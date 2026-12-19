import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { DashboardGrid } from "./DashboardGrid";
import type { WidgetDefinition } from "./DashboardGrid";
import { defaultLayout, widgetIds } from "./dashboardLayout";
import type { BoardSize, DashboardLayout, WidgetId } from "./dashboardLayout";

const square: BoardSize = { cols: 4, rows: 4 };

const labels: Record<WidgetId, string> = { calendar: "Calendar", tasks: "To do", shopping: "Shopping", meals: "Meals", weather: "Weather", clock: "Clock" };
const widgets = Object.fromEntries(widgetIds.map((id) => [id, {
  label: labels[id],
  icon: null,
  content: <button type="button">Open {labels[id]}</button>,
} satisfies WidgetDefinition])) as Record<WidgetId, WidgetDefinition>;

const current: { layout: DashboardLayout } = { layout: [] };
function Harness({ customizing }: { customizing: boolean }) {
  const [layout, setLayout] = useState<DashboardLayout>(defaultLayout(square));
  const update = (next: DashboardLayout) => {
    current.layout = next;
    setLayout(next);
  };
  return <DashboardGrid board={square} customizing={customizing} layout={layout} onChange={update} widgets={widgets} />;
}

const placement = (id: WidgetId) => current.layout.find((candidate) => candidate.id === id);

describe("DashboardGrid", () => {
  beforeEach(() => { current.layout = defaultLayout(square); });

  it("shows plain widgets outside customize mode", () => {
    render(<Harness customizing={false} />);
    expect(screen.getByRole("button", { name: "Open To do" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Move / })).not.toBeInTheDocument();
  });

  it("moves and resizes with the keyboard, refusing overlaps", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness customizing />);
    // Widget content can't be tapped by accident while customizing.
    expect(container.querySelector('[data-widget="tasks"] .widget-content')).toHaveAttribute("inert");

    // Shrink Shopping to one cell, then move it right into the freed cell.
    fireEvent.keyDown(screen.getByRole("button", { name: "Resize Shopping" }), { key: "ArrowLeft" });
    expect(placement("shopping")).toMatchObject({ x: 2, w: 1 });
    fireEvent.keyDown(screen.getByRole("button", { name: "Move Shopping" }), { key: "ArrowRight" });
    expect(placement("shopping")).toMatchObject({ x: 3, y: 3 });
    // To do can't grow into Shopping's cell: there's nowhere left for Shopping to go.
    fireEvent.keyDown(screen.getByRole("button", { name: "Resize To do" }), { key: "ArrowDown" });
    expect(placement("tasks")).toMatchObject({ h: 3 });
    expect(screen.getByRole("status")).toHaveTextContent("No room there");

    await user.click(screen.getByRole("button", { name: "Remove Calendar" }));
    expect(placement("calendar")).toBeUndefined();
  });

  it("adds a widget from an empty cell", async () => {
    const user = userEvent.setup();
    render(<Harness customizing />);
    await user.click(screen.getByRole("button", { name: "Remove Shopping" }));
    await user.click(screen.getByRole("button", { name: "Add a widget at column 3, row 4" }));
    const dialog = screen.getByRole("dialog", { name: "Add a widget" });
    expect(within(dialog).getAllByRole("button").map((button) => button.textContent)).toEqual(["", "Shopping", "Meals", "Weather", "Clock"]);
    await user.click(within(dialog).getByRole("button", { name: "Weather" }));
    expect(placement("weather")).toEqual({ id: "weather", x: 2, y: 3, w: 2, h: 1 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("drags a widget to free cells, snapping by whole cells", () => {
    render(<Harness customizing />);
    fireEvent.click(screen.getByRole("button", { name: "Remove To do" }));
    const handle = screen.getByRole("button", { name: "Move Shopping" });
    // jsdom has no layout, so each cell step falls back to one pixel.
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 0, clientY: -3 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 0, clientY: -3 });
    expect(placement("shopping")).toMatchObject({ x: 2, y: 0 });
  });

  it("previews a drag live and pushes widgets out of the way", () => {
    const { container } = render(<Harness customizing />);
    const shownHeight = (id: WidgetId) => (container.querySelector(`[data-widget="${id}"]`) as HTMLElement).style.getPropertyValue("--h");
    fireEvent.keyDown(screen.getByRole("button", { name: "Resize Shopping" }), { key: "ArrowLeft" });

    // Drag To do's corner up two cells. The board shows the result before it's dropped.
    const corner = screen.getByRole("button", { name: "Resize To do" });
    fireEvent.pointerDown(corner, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 0, clientY: -2 });
    expect(shownHeight("tasks")).toBe("1");
    expect(placement("tasks")).toMatchObject({ h: 3 });
    fireEvent.pointerUp(corner, { pointerId: 1, clientX: 0, clientY: -2 });
    expect(placement("tasks")).toMatchObject({ y: 0, h: 1 });

    // Move Shopping up onto To do: To do takes the row Shopping left.
    const move = screen.getByRole("button", { name: "Move Shopping" });
    for (let step = 0; step < 3; step += 1) fireEvent.keyDown(move, { key: "ArrowUp" });
    expect(placement("shopping")).toMatchObject({ x: 2, y: 0 });
    expect(placement("tasks")).toMatchObject({ x: 2, y: 1 });
    expect(screen.getByRole("status")).toHaveTextContent("Shopping moved. To do made room.");
  });
});
