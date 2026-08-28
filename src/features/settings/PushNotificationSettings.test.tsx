import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HouseholdContext } from "../household/HouseholdContext";
import type { HouseholdContextValue } from "../household/HouseholdContext";
import { PushNotificationSettings } from "./PushNotificationSettings";

const pushMocks = vi.hoisted(() => ({
  disablePushNotifications: vi.fn(),
  enablePushNotifications: vi.fn(),
  getPushRegistrationStatus: vi.fn(),
  updatePushPreferences: vi.fn(),
}));

vi.mock("../../integrations/pushNotifications", () => pushMocks);

const householdValue: HouseholdContextValue = {
  state: "ready",
  household: {
    id: "household-1",
    name: "Test household",
    timezone: "Australia/Sydney",
    role: "owner",
    weatherLocation: null,
  },
  profiles: [],
  invitations: [],
  error: null,
  createProfile: async () => undefined,
  updateProfile: async () => undefined,
  deleteProfile: async () => undefined,
  inviteAdult: async () => undefined,
  revokeInvitation: async () => undefined,
  updateWeatherLocation: async () => undefined,
  refresh: async () => undefined,
};

const disabledStatus = {
  supported: true,
  configured: true,
  permission: "default" as const,
  registered: false,
  preferences: {
    taskAssignments: true,
    taskDue: true,
    householdTasks: false,
  },
};

describe("PushNotificationSettings", () => {
  it("enables this device and saves its notification categories", async () => {
    const user = userEvent.setup();
    pushMocks.getPushRegistrationStatus
      .mockResolvedValueOnce(disabledStatus)
      .mockResolvedValueOnce({ ...disabledStatus, permission: "granted", registered: true });
    pushMocks.enablePushNotifications.mockResolvedValue({});
    pushMocks.updatePushPreferences.mockResolvedValue(undefined);

    render(
      <HouseholdContext.Provider value={householdValue}>
        <PushNotificationSettings />
      </HouseholdContext.Provider>,
    );

    await user.click(await screen.findByRole("button", { name: "Enable notifications" }));
    expect(pushMocks.enablePushNotifications).toHaveBeenCalledWith(
      "household-1",
      disabledStatus.preferences,
    );

    const householdTasks = await screen.findByRole("checkbox", {
      name: /Unassigned household tasks/,
    });
    await user.click(householdTasks);
    await waitFor(() => expect(pushMocks.updatePushPreferences).toHaveBeenCalledWith(
      "household-1",
      { ...disabledStatus.preferences, householdTasks: true },
    ));
  });
});
