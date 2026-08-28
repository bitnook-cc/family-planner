import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PwaInstallProvider } from "../install/PwaInstallProvider";
import { PwaInstallSettings } from "./PwaInstallSettings";

describe("PwaInstallSettings", () => {
  it("opens a captured browser install prompt and responds to installation", async () => {
    const user = userEvent.setup();
    const prompt = vi.fn().mockResolvedValue({ outcome: "accepted", platform: "web" });

    render(
      <PwaInstallProvider>
        <PwaInstallSettings />
      </PwaInstallProvider>,
    );

    const installEvent = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt,
    });
    fireEvent(window, installEvent);

    await user.click(await screen.findByRole("button", { name: "Install Homebase" }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.getByText(/Installation accepted/)).toBeInTheDocument();

    fireEvent(window, new Event("appinstalled"));
    expect(await screen.findByText("Homebase is installed")).toBeInTheDocument();
  });
});
