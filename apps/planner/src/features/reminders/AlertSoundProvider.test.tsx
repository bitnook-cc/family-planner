import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponsibilityTask } from "../../integrations/responsibilities";
import { HouseholdContext } from "../household/HouseholdContext";
import { AlertSoundProvider } from "./AlertSoundProvider";
import { useAlertSound } from "./AlertSoundContext";
import { ResponsibilitiesContext } from "../responsibilities/ResponsibilitiesContext";

const oscillatorStart = vi.fn();

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  state: AudioContextState = "suspended";
  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
  }
  createOscillator() {
    return {
      type: "sine",
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: oscillatorStart,
      stop: vi.fn(),
    };
  }
  async resume() {
    this.state = "running";
  }
  async suspend() {
    this.state = "suspended";
  }
  async close() {
    this.state = "closed";
  }
}

function TestSoundControl() {
  const { testSound } = useAlertSound();
  const [result, setResult] = useState("");
  return <><button onClick={() => void testSound().then((played) => setResult(played ? "played" : "blocked"))} type="button">Test sound</button><span>{result}</span></>;
}

function Harness({ withReminder = true }: { withReminder?: boolean }) {
  const [task, setTask] = useState<ResponsibilityTask>({
    id: "task-1",
    title: "Leave for school",
    notes: null,
    dueDate: "2020-01-01",
    dueTime: "08:00",
    recurrence: "none",
    alert: true,
    profileIds: [],
    completed: false,
    occurrenceDate: "2020-01-01",
    scheduledToday: true,
    timing: "",
    subtasks: [],
  });
  return (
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
      updateWeatherLocation: vi.fn(),
      refresh: vi.fn(),
    }}>
      <ResponsibilitiesContext.Provider value={{
        state: "ready",
        tasks: withReminder ? [task] : [],
        error: null,
        refresh: vi.fn(),
        createTask: vi.fn(),
        updateTask: vi.fn(),
        deleteTask: vi.fn(),
        toggleTask: async () => setTask((current) => ({ ...current, completed: !current.completed })),
      }}>
        <AlertSoundProvider><div>Planner</div><TestSoundControl /></AlertSoundProvider>
      </ResponsibilitiesContext.Provider>
    </HouseholdContext.Provider>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  oscillatorStart.mockClear();
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    value: FakeAudioContext,
  });
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    value: undefined,
  });
});

describe("AlertSoundProvider", () => {
  it("repeats the alert sound until the alerted task is done", async () => {
    render(<Harness />);
    expect(screen.getByRole("alertdialog", { name: "Reminder: Leave for school" })).toBeInTheDocument();

    await act(async () => fireEvent.pointerDown(document.body));
    expect(oscillatorStart).toHaveBeenCalledTimes(3);

    act(() => vi.advanceTimersByTime(4_000));
    expect(oscillatorStart).toHaveBeenCalledTimes(6);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Done" })));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(8_000));
    expect(oscillatorStart).toHaveBeenCalledTimes(6);
  });

  it("plays a single notification tone when explicitly tested", async () => {
    render(<Harness withReminder={false} />);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Test sound" })));

    expect(oscillatorStart).toHaveBeenCalledTimes(3);
    expect(screen.getByText("played")).toBeInTheDocument();
  });
});
