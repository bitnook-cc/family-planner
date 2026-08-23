import { describe, expect, it } from "vitest";
import { createOriginPolicy } from "./origins.ts";

describe("createOriginPolicy", () => {
  const policy = createOriginPolicy(
    "https://homebase.bitnook.cc",
    "http://localhost:5173, http://127.0.0.1:5173",
  );

  it("always allows the canonical app origin", () => {
    const request = new Request("https://example.supabase.co/functions/v1/google-calendar", {
      headers: { Origin: "https://homebase.bitnook.cc" },
    });

    expect(policy.isRequestAllowed(request)).toBe(true);
    expect(policy.appOriginForRequest(request)).toBe("https://homebase.bitnook.cc");
  });

  it("allows configured local origins", () => {
    const request = new Request("https://example.supabase.co/functions/v1/google-calendar", {
      headers: { Origin: "http://localhost:5173" },
    });

    expect(policy.isRequestAllowed(request)).toBe(true);
    expect(policy.appOriginForRequest(request)).toBe("http://localhost:5173");
  });

  it("rejects browser requests from other origins", () => {
    const request = new Request("https://example.supabase.co/functions/v1/google-calendar", {
      headers: { Origin: "https://example.com" },
    });

    expect(policy.isRequestAllowed(request)).toBe(false);
    expect(policy.allowedOrigin("https://example.com")).toBeNull();
  });

  it("allows requests without an Origin header and uses the canonical fallback", () => {
    const request = new Request("https://example.supabase.co/functions/v1/google-calendar");

    expect(policy.isRequestAllowed(request)).toBe(true);
    expect(policy.appOriginForRequest(request)).toBe("https://homebase.bitnook.cc");
  });

  it("rejects configuration values that are not origins", () => {
    expect(() => createOriginPolicy("https://homebase.bitnook.cc/settings")).toThrow(
      "without paths",
    );
    expect(() =>
      createOriginPolicy("https://homebase.bitnook.cc", "file:///tmp/homebase"),
    ).toThrow("without paths");
  });
});
