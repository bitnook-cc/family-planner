import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { GooglePlaceDetails } from "../../integrations/googlePlaces";
import { GooglePlaceTypeahead } from "./GooglePlaceTypeahead";

const { autocomplete, details } = vi.hoisted(() => ({
  autocomplete: vi.fn(async (...args: [string, string, string]) => {
    void args;
    return [{
      id: "place-1",
      name: "Sydney NSW, Australia",
      primaryText: "Sydney",
      secondaryText: "NSW, Australia",
    }];
  }),
  details: vi.fn(async (...args: [string, string, string]) => {
    void args;
    return {
      id: "place-1",
      name: "Sydney NSW, Australia",
      latitude: -33.8678,
      longitude: 151.2073,
    };
  }),
}));

vi.mock("../../integrations/googlePlaces", () => ({
  autocompleteGooglePlaces: autocomplete,
  getGooglePlaceDetails: details,
}));

function Harness({ onSelected }: { onSelected: (place: GooglePlaceDetails) => void }) {
  const [value, setValue] = useState("");
  return (
    <GooglePlaceTypeahead
      householdId="household-1"
      id="test-location"
      label="Location"
      onChange={setValue}
      onPlaceSelected={onSelected}
      value={value}
    />
  );
}

describe("GooglePlaceTypeahead", () => {
  it("debounces suggestions and completes the same Places session on selection", async () => {
    autocomplete.mockClear();
    details.mockClear();
    const selected = vi.fn<(place: GooglePlaceDetails) => void>();
    const user = userEvent.setup();
    render(<Harness onSelected={selected} />);

    await user.type(screen.getByRole("combobox", { name: "Location" }), "Syd");
    const option = await screen.findByRole("option", { name: /Sydney/ });
    expect(autocomplete).toHaveBeenCalledOnce();
    const sessionToken = autocomplete.mock.calls[0][2];

    await user.click(option);

    await waitFor(() => expect(details).toHaveBeenCalledWith(
      "household-1",
      "place-1",
      sessionToken,
    ));
    expect(screen.getByRole("combobox", { name: "Location" }))
      .toHaveValue("Sydney NSW, Australia");
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({
      latitude: -33.8678,
      longitude: 151.2073,
    }));
  });
});
