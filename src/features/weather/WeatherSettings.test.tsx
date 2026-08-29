import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HouseholdContext } from "../household/HouseholdContext";
import { WeatherSettings } from "./WeatherSettings";

const { autocomplete, details } = vi.hoisted(() => ({
  autocomplete: vi.fn(async (...args: [string, string, string]) => {
    void args;
    return [{
      id: "place-1",
      name: "1 Example Street, Sydney NSW, Australia",
      primaryText: "1 Example Street",
      secondaryText: "Sydney NSW, Australia",
    }];
  }),
  details: vi.fn(async (...args: [string, string, string]) => {
    void args;
    return {
      id: "place-1",
      name: "1 Example Street, Sydney NSW, Australia",
      latitude: -33.8678,
      longitude: 151.2073,
    };
  }),
}));

vi.mock("../../integrations/googlePlaces", () => ({
  autocompleteGooglePlaces: autocomplete,
  getGooglePlaceDetails: details,
}));

describe("WeatherSettings", () => {
  it("stores the canonical Google place and coordinates", async () => {
    const updateWeatherLocation = vi.fn(async () => undefined);
    const user = userEvent.setup();
    render(
      <HouseholdContext.Provider value={{
        state: "ready",
        household: {
          id: "household-1",
          name: "Example household",
          timezone: "Australia/Sydney",
          role: "owner",
          weatherLocation: null,
        },
        profiles: [],
        invitations: [],
        error: null,
        createProfile: vi.fn(),
        updateProfile: vi.fn(),
        deleteProfile: vi.fn(),
        inviteAdult: vi.fn(),
        revokeInvitation: vi.fn(),
        updateWeatherLocation,
        refresh: vi.fn(),
      }}>
        <WeatherSettings />
      </HouseholdContext.Provider>,
    );

    await user.type(screen.getByRole("combobox", { name: "Household location" }), "Example");
    await user.click(await screen.findByRole("option", { name: /1 Example Street/ }));

    await waitFor(() => expect(updateWeatherLocation).toHaveBeenCalledWith({
      name: "1 Example Street, Sydney NSW, Australia",
      latitude: -33.8678,
      longitude: 151.2073,
    }));
    expect(screen.getByRole("status")).toHaveTextContent("Weather location set");
  });
});
