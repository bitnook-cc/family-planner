import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GooglePhotosSettings } from "./GooglePhotosSettings";

const photosMocks = vi.hoisted(() => ({
  household: { id: "household-1" },
  beginGooglePhotosConnection: vi.fn(),
  disconnectGooglePhotos: vi.fn(),
  getGooglePhotosStatus: vi.fn(),
  pollGooglePhotosConnection: vi.fn(),
}));

vi.mock("../../integrations/googlePhotos", () => photosMocks);
vi.mock("../../integrations/supabase/client", () => ({
  isSupabaseConfigured: true,
}));
vi.mock("../household/HouseholdContext", () => ({
  useHousehold: () => ({ household: photosMocks.household }),
}));

describe("GooglePhotosSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resumes a pending authorization and shows the settings QR fallback", async () => {
    photosMocks.getGooglePhotosStatus.mockResolvedValue({
      configured: true,
      connected: false,
      mediaSourcesSet: false,
      mediaSources: [],
      pendingAuthorization: {
        attemptId: "attempt-1",
        userCode: "ABCD-EFGH",
        verificationUrl: "https://google.com/device",
        intervalSeconds: 0.01,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      },
    });
    photosMocks.pollGooglePhotosConnection.mockResolvedValue({
      state: "connected",
      configured: true,
      connected: true,
      displayName: "Homebase picture mode",
      settingsUri: "https://photos.google.com/ambient/settings/device-1",
      mediaSourcesSet: false,
      mediaSources: [],
    });

    render(<GooglePhotosSettings />);

    await waitFor(() => expect(photosMocks.pollGooglePhotosConnection).toHaveBeenCalledWith(
      "household-1",
      "attempt-1",
    ));
    expect(await screen.findByRole("img", {
      name: "QR code for Google Photos album settings",
    })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open on this device/i })).toHaveAttribute(
      "href",
      "https://photos.google.com/ambient/settings/device-1",
    );
  });
});
