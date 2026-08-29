import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseholdReminder } from "../../integrations/reminders";
import { HouseholdContext } from "../household/HouseholdContext";
import { AlertSoundProvider } from "./AlertSoundProvider";
import { useAlertSound } from "./AlertSoundContext";
import { ReminderContext } from "./ReminderContext";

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
  const [reminder, setReminder] = useState<HouseholdReminder>({
    id: "reminder-1",
    title: "Leave for school",
    notes: null,
    startsOn: "2020-01-01",
    reminderTime: "08:00",
    recurrence: "none",
    profileIds: [],
    occurrenceDate: "2020-01-01",
    scheduledToday: false,
    acknowledged: false,
    acknowledgedAt: null,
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
      <ReminderContext.Provider value={{
        state: "ready",
        reminders: withReminder ? [reminder] : [],
        error: null,
        refresh: vi.fn(),
        createReminder: vi.fn(),
        updateReminder: vi.fn(),
        deleteReminder: vi.fn(),
        acknowledgeReminder: async () => setReminder((current) => ({
          ...current,
          acknowledged: true,
          acknowledgedAt: new Date().toISOString(),
        })),
      }}>
        <AlertSoundProvider><div>Planner</div><TestSoundControl /></AlertSoundProvider>
      </ReminderContext.Provider>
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
  it("repeats the alert sound until the reminder is acknowledged", async () => {
    render(<Harness />);
    expect(screen.getByRole("alertdialog", { name: "Reminder: Leave for school" })).toBeInTheDocument();

    await act(async () => fireEvent.pointerDown(document.body));
    expect(oscillatorStart).toHaveBeenCalledTimes(3);

    act(() => vi.advanceTimersByTime(4_000));
    expect(oscillatorStart).toHaveBeenCalledTimes(6);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Acknowledge" })));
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
