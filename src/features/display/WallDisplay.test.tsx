import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WallDisplay, WallDisplaySettings } from "./WallDisplay";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("wall keep-awake lifecycle", () => {
  it("reacquires after visibility returns and releases on disable", async () => {
    const locks: Array<EventTarget & { release: ReturnType<typeof vi.fn> }> = [];
    const request = vi.fn(async () => {
      const lock = Object.assign(new EventTarget(), { release: vi.fn(async () => undefined) });
      locks.push(lock);
      return lock;
    });
    vi.stubGlobal("navigator", { wakeLock: { request } });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const user = userEvent.setup();
    render(<><WallDisplay /><WallDisplaySettings /></>);
    await user.click(screen.getByRole("button", { name: "Wall mode off" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("screen"));
    visibility.mockReturnValue("hidden");
    act(() => { locks[0].dispatchEvent(new Event("release")); document.dispatchEvent(new Event("visibilitychange")); });
    expect(request).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: "Wall mode on" }));
    expect(locks[1].release).toHaveBeenCalledOnce();
    expect(document.documentElement).not.toHaveClass("wall-mode");
  });

  it("explains when the device rejects keep-awake", async () => {
    vi.stubGlobal("navigator", { wakeLock: { request: vi.fn().mockRejectedValue(new Error("Power saving")) } });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    localStorage.setItem("homebase:wall-mode:v1", "true");
    render(<WallDisplay />);
    expect(await screen.findByText(/Keep-awake unavailable/)).toBeInTheDocument();
  });
});
