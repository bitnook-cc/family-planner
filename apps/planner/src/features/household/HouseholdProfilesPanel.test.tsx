import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "./HouseholdContext";
import { HouseholdProfilesPanel } from "./HouseholdProfilesPanel";

describe("HouseholdProfilesPanel", () => {
  it("can invite an adult to claim an existing profile", async () => {
    const user = userEvent.setup();
    const inviteAdult = vi.fn(async () => undefined);
    render(
      <AuthContext.Provider value={{ status: "signedIn", user: null, signInWithGoogle: vi.fn(), signOut: vi.fn() }}>
        <HouseholdContext.Provider value={{
          state: "ready",
          household: { id: "household-1", name: "Example household", timezone: "Australia/Sydney", role: "owner", weatherLocation: null },
          profiles: [{ id: "profile-1", householdId: "household-1", linkedUserId: null, kind: "child", name: "Sam", colour: "#705a9f" }],
          invitations: [],
          error: null,
          createProfile: vi.fn(),
          updateProfile: vi.fn(),
          deleteProfile: vi.fn(),
          inviteAdult,
          revokeInvitation: vi.fn(),
          updateWeatherLocation: vi.fn(),
          refresh: vi.fn(),
        }}>
          <HouseholdProfilesPanel />
        </HouseholdContext.Provider>
      </AuthContext.Provider>,
    );

    await user.type(screen.getByRole("textbox", { name: "Adult email address" }), "sam@example.com");
    await user.selectOptions(screen.getByRole("combobox", { name: "Profile to promote" }), "profile-1");
    await user.click(screen.getByRole("button", { name: "Invite" }));

    expect(inviteAdult).toHaveBeenCalledWith("sam@example.com", "profile-1");
    expect(await screen.findByText("Invitation recorded. Email delivery is not connected yet.")).toBeInTheDocument();
  });
});
