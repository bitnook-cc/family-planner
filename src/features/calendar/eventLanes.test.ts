import { describe, expect, it } from "vitest";
import { eventLanes } from "./eventLanes";

describe("calendar overlap layout", () => {
  it("splits overlapping events and reuses a lane after one ends", () => {
    const result = eventLanes([
      { id: "long", start: "9:00 am", end: "11:00 am" },
      { id: "first", start: "9:30 am", end: "10:00 am" },
      { id: "second", start: "10:00 am", end: "10:30 am" },
      { id: "later", start: "12:00 pm", end: "1:00 pm" },
    ]);
    expect(result.get("long")).toEqual({ lane: 0, count: 2 });
    expect(result.get("first")).toEqual({ lane: 1, count: 2 });
    expect(result.get("second")).toEqual({ lane: 1, count: 2 });
    expect(result.get("later")).toEqual({ lane: 0, count: 1 });
  });
});
