import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import { HouseholdContext } from "../household/HouseholdContext";
import type { CalendarReplicaSnapshot } from "./CalendarReplicaContext";
import {
  CALENDAR_SIGNAL_DEBOUNCE_MS,
  CALENDAR_SYNC_INTERVAL_MS,
  CalendarReplicaProvider,
} from "./CalendarReplicaProvider";
import { useGoogleCalendarEvents } from "./calendarEvents";
import { GoogleCalendarContext } from "./GoogleCalendarContext";
import { useCalendarReplica } from "./CalendarReplicaContext";

const mocks = vi.hoisted(() => ({
  getEvents: vi.fn(),
  readReplica: vi.fn(),
  writeReplica: vi.fn(),
  realtime: {
    handlers: [] as { table: string; filter: string; handler: () => void }[],
    removed: 0,
  },
}));

vi.mock("../../integrations/supabase/client", () => {
  const channel = {
    on(_type: string, options: { table: string; filter: string }, handler: () => void) {
      mocks.realtime.handlers.push({ table: options.table, filter: options.filter, handler });
      return channel;
    },
    subscribe: () => channel,
  };
  return {
    isSupabaseConfigured: true,
    supabase: {
      channel: () => channel,
      removeChannel: async () => { mocks.realtime.removed += 1; },
    },
  };
});

vi.mock("../../integrations/googleCalendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../integrations/googleCalendar")>()),
  getGoogleCalendarEvents: mocks.getEvents,
}));

vi.mock("./calendarReplicaStorage", () => ({
  readCalendarReplica: mocks.readReplica,
  writeCalendarReplica: mocks.writeReplica,
}));

const household = {
  id: "household-1",
  name: "Example household",
  timezone: "Australia/Sydney",
  role: "owner" as const,
  weatherLocation: null,
};

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthContext.Provider value={{
      status: "signedIn",
      user: null,
      signInWithGoogle: vi.fn(async () => undefined),
      signOut: vi.fn(async () => undefined),
    }}>
      <HouseholdContext.Provider value={{
        state: "ready",
        household,
        profiles: [{
          id: "max",
          householdId: household.id,
          linkedUserId: null,
          kind: "child",
          name: "Max",
          colour: "#705a9f",
        }],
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
        <GoogleCalendarContext.Provider value={{
          state: "ready",
          connection: {
            connected: true,
            calendars: [{
              id: "family",
              summary: "Family",
              accessRole: "owner",
              primary: false,
            }],
            defaultCalendarId: "family",
          },
          error: null,
          connect: vi.fn(),
          createCalendar: vi.fn(),
          disconnect: vi.fn(),
          refresh: vi.fn(),
          selectDefault: vi.fn(),
          setOptions: vi.fn(),
        }}>
          <CalendarReplicaProvider>{children}</CalendarReplicaProvider>
        </GoogleCalendarContext.Provider>
      </HouseholdContext.Provider>
    </AuthContext.Provider>
  );
}

function ReplicaConsumer({ timeMin, timeMax }: { timeMin: Date; timeMax: Date }) {
  const { events, state, error } = useGoogleCalendarEvents(timeMin, timeMax);
  return (
    <div>
      <span data-testid="replica-state">{state}</span>
      <span>{error}</span>
      {events.map((event) => <strong key={event.id}>{event.title}</strong>)}
    </div>
  );
}

async function flushPromises() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

beforeEach(() => {
  mocks.getEvents.mockReset();
  mocks.readReplica.mockReset();
  mocks.writeReplica.mockReset();
  mocks.realtime.handlers = [];
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Mirrors CalendarSetupBoundary: hides the app while the replica is loading. */
function StartupGate({ children }: { children: React.ReactNode }) {
  const { state, hasReplica } = useCalendarReplica();
  if (!hasReplica && (state === "idle" || state === "loading")) return <p>Loading your homebase…</p>;
  return children;
}

describe("CalendarReplicaProvider", () => {
  it("does not loop when sync keeps failing and nothing is cached", async () => {
    mocks.readReplica.mockResolvedValue(null);
    mocks.getEvents.mockRejectedValue(new Error("Google Calendar access has expired. Open Settings and choose Reconnect."));

    render(
      <Providers>
        <StartupGate>
          <ReplicaConsumer timeMin={new Date("2026-09-01T00:00:00Z")} timeMax={new Date("2026-09-02T00:00:00Z")} />
          <ReplicaConsumer timeMin={new Date("2026-09-03T00:00:00Z")} timeMax={new Date("2026-09-04T00:00:00Z")} />
        </StartupGate>
      </Providers>,
    );

    await waitFor(() => expect(screen.getAllByTestId("replica-state")[0]).toHaveTextContent("error"));
    expect(screen.getAllByText(/choose Reconnect/)[0]).toBeInTheDocument();
    for (let round = 0; round < 5; round += 1) {
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        await flushPromises();
      });
    }
    // One initial sync; the views' range requests and focus retries are held
    // back until the calendar connection changes (for example after Reconnect).
    expect(mocks.getEvents).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Loading your homebase…")).not.toBeInTheDocument();
  });

  it("shows an offline result instead of an endless startup spinner without a cache", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
    mocks.readReplica.mockResolvedValue(null);
    render(<Providers><ReplicaConsumer timeMin={new Date("2026-09-01T00:00:00Z")} timeMax={new Date("2026-09-02T00:00:00Z")} /></Providers>);
    await waitFor(() => expect(screen.getByTestId("replica-state")).toHaveTextContent("offline"));
    expect(screen.getByText(/no synced Google Calendar events/i)).toBeInTheDocument();
    expect(mocks.getEvents).not.toHaveBeenCalled();
  });

  it("starts syncing immediately after login without mounting a calendar view", async () => {
    mocks.readReplica.mockResolvedValue(null);
    mocks.getEvents.mockResolvedValue({
      calendarId: "family",
      timeZone: household.timezone,
      events: [],
    });
    mocks.writeReplica.mockResolvedValue(undefined);

    render(<Providers><p>Planner shell</p></Providers>);

    await waitFor(() => expect(mocks.getEvents).toHaveBeenCalledTimes(1));
    expect(mocks.getEvents).toHaveBeenCalledWith(
      household.id,
      expect.any(String),
      expect.any(String),
    );
    await waitFor(() => expect(mocks.writeReplica).toHaveBeenCalledTimes(1));
  });

  it("powers calendar reads from the cached replica when sync is unavailable", async () => {
    const timeMin = new Date();
    timeMin.setHours(0, 0, 0, 0);
    const timeMax = new Date(timeMin);
    timeMax.setDate(timeMax.getDate() + 1);
    const cacheMin = new Date(timeMin);
    cacheMin.setDate(cacheMin.getDate() - 1);
    const cacheMax = new Date(timeMax);
    cacheMax.setDate(cacheMax.getDate() + 1);
    const date = `${timeMin.getFullYear()}-${String(timeMin.getMonth() + 1).padStart(2, "0")}-${String(
      timeMin.getDate(),
    ).padStart(2, "0")}`;
    const cached: CalendarReplicaSnapshot = {
      version: 1,
      householdId: household.id,
      calendarId: "family",
      syncedAt: "2026-08-17T00:00:00.000Z",
      windows: [{
        timeMin: cacheMin.toISOString(),
        timeMax: cacheMax.toISOString(),
        timeZone: household.timezone,
        syncedAt: "2026-08-17T00:00:00.000Z",
        events: [{
          id: "cached-event",
          summary: "Cached school pickup",
          start: { dateTime: `${date}T15:00:00+10:00` },
          end: { dateTime: `${date}T15:30:00+10:00` },
          extendedProperties: {
            shared: { familyPlannerProfileIds: JSON.stringify(["max"]) },
          },
        }],
      }],
    };
    mocks.readReplica.mockResolvedValue(cached);
    mocks.getEvents.mockRejectedValue(new Error("network unavailable"));

    render(
      <Providers>
        <ReplicaConsumer timeMin={timeMin} timeMax={timeMax} />
      </Providers>,
    );

    expect(await screen.findByText("Cached school pickup")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("replica-state")).toHaveTextContent("offline"));
    expect(screen.getByText(/showing the last synced events/i)).toBeInTheDocument();
  });

  it("refreshes the active replica periodically", async () => {
    vi.useFakeTimers();
    mocks.readReplica.mockResolvedValue(null);
    mocks.getEvents.mockResolvedValue({
      calendarId: "family",
      timeZone: household.timezone,
      events: [],
    });
    mocks.writeReplica.mockResolvedValue(undefined);

    render(<Providers><p>Planner shell</p></Providers>);
    await act(flushPromises);
    expect(mocks.getEvents).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CALENDAR_SYNC_INTERVAL_MS);
      await flushPromises();
    });

    expect(mocks.getEvents).toHaveBeenCalledTimes(2);
  });

  it("syncs within seconds when Google reports a change for the household", async () => {
    vi.useFakeTimers();
    mocks.readReplica.mockResolvedValue(null);
    mocks.getEvents.mockResolvedValue({ calendarId: "family", timeZone: household.timezone, events: [] });
    mocks.writeReplica.mockResolvedValue(undefined);

    render(<Providers><p>Planner shell</p></Providers>);
    await act(flushPromises);
    expect(mocks.getEvents).toHaveBeenCalledTimes(1);

    const signal = mocks.realtime.handlers.find((entry) => entry.table === "calendar_sync_signals");
    expect(signal?.filter).toBe(`household_id=eq.${household.id}`);
    await act(async () => {
      signal?.handler();
      signal?.handler();
      await vi.advanceTimersByTimeAsync(CALENDAR_SIGNAL_DEBOUNCE_MS);
      await flushPromises();
    });

    expect(mocks.getEvents).toHaveBeenCalledTimes(2);
  });
});
