import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  insert: vi.fn(),
}));

vi.mock("./supabase/client", () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: (payload: Record<string, unknown>) => {
        database.insert(payload);
        return {
          select: () => ({
            single: async () => ({
              data: {
                id: "profile-1",
                household_id: "household-1",
                linked_user_id: null,
                kind: "child",
                name: "Sam",
                colour: "#705a9f",
              },
              error: null,
            }),
          }),
        };
      },
    })),
  },
}));

import { createHouseholdProfile } from "./household";

describe("household profile persistence", () => {
  beforeEach(() => database.insert.mockClear());

  it("does not write the server-controlled linked account column", async () => {
    await createHouseholdProfile("household-1", {
      name: "Sam",
      kind: "child",
      colour: "#705a9f",
    });

    expect(database.insert).toHaveBeenCalledWith({
      household_id: "household-1",
      name: "Sam",
      kind: "child",
      colour: "#705a9f",
    });
  });
});
