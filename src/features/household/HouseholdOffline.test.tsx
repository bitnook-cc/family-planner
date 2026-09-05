import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdProvider } from "./HouseholdProvider";
import { useHousehold } from "./HouseholdContext";

vi.mock("../../integrations/household", async (original) => ({
  ...await original<typeof import("../../integrations/household")>(),
  getHouseholdSnapshot: vi.fn().mockRejectedValue(new Error("offline")),
}));
function Probe() { const { household, state } = useHousehold(); return <p>{state}: {household?.name}</p>; }
describe("offline household bootstrap", () => {
  it("hydrates only the signed-in account's household after a network failure", async () => {
    localStorage.setItem("homebase:bootstrap:account-a", JSON.stringify({ household: { id: "a", name: "Cached household A", timezone: "Australia/Sydney", role: "owner", weatherLocation: null }, profiles: [], invitations: [] }));
    localStorage.setItem("homebase:bootstrap:account-b", JSON.stringify({ household: { id: "b", name: "Private household B" }, profiles: [], invitations: [] }));
    render(<AuthContext.Provider value={{ user: { id: "account-a" } as User, status: "signedIn", signInWithGoogle: vi.fn(), signOut: vi.fn() }}><HouseholdProvider><Probe /></HouseholdProvider></AuthContext.Provider>);
    await waitFor(() => expect(screen.getByText("ready: Cached household A")).toBeInTheDocument());
    expect(screen.queryByText(/Private household B/)).not.toBeInTheDocument();
  });
});
