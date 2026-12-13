import { beforeEach, describe, expect, it } from "vitest";
import { resetGoogleReturn, takeGoogleReturn } from "./googleReturn";

describe("takeGoogleReturn", () => {
  beforeEach(() => resetGoogleReturn());

  it("turns Google's error reason into a sentence and cleans the address bar", () => {
    window.history.replaceState(null, "", "/?google=error&reason=missing_refresh_token&keep=1#top");
    const result = takeGoogleReturn();
    expect(result).toMatchObject({ status: "error", reason: "missing_refresh_token" });
    expect(result?.status === "error" && result.message).toMatch(/lasting access/);
    expect(window.location.search).toBe("?keep=1");
    expect(window.location.hash).toBe("#top");
    // Read once: a later call returns the same result.
    expect(takeGoogleReturn()).toBe(result);
  });

  it("ignores ordinary visits", () => {
    window.history.replaceState(null, "", "/calendar");
    expect(takeGoogleReturn()).toBeNull();
  });
});
