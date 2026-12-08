export type SetupStepId = "people" | "calendar" | "calendars" | "location" | "notifications" | "install";

export interface SetupStep {
  id: SetupStepId;
  label: string;
  done: boolean;
  /** Heading id of the settings card that completes this step. */
  target: string;
}

export interface SetupInputs {
  demo: boolean;
  profileCount: number;
  calendarConnected: boolean;
  /** Calendars chosen to show, with the people each belongs to. */
  calendarSources: Array<{ profileIds: string[] }>;
  hasHomeLocation: boolean;
  pushRegistered: boolean;
  installed: boolean;
}

/**
 * The "Finish setup" steps. Demo mode has a seeded calendar and weather, so
 * those count as done there.
 */
export function setupSteps(input: SetupInputs): SetupStep[] {
  const calendarConnected = input.demo || input.calendarConnected;
  return [
    { id: "people", label: "Add family members", done: input.profileCount >= 2, target: "household-people-title" },
    { id: "calendar", label: "Connect Google Calendar", done: calendarConnected, target: "calendar-settings-title" },
    {
      id: "calendars",
      label: "Choose calendars to show",
      // A single default calendar with nobody ticked means it hasn't been looked at yet.
      done: input.demo || (calendarConnected && (input.calendarSources.length > 1 || input.calendarSources.some((source) => source.profileIds.length > 0))),
      target: "calendar-settings-title",
    },
    { id: "location", label: "Set home location (weather & travel)", done: input.demo || input.hasHomeLocation, target: "weather-settings-title" },
    { id: "notifications", label: "Turn on notifications on your phone", done: input.pushRegistered, target: "push-settings-title" },
    { id: "install", label: "Install on this tablet", done: input.installed, target: "install-settings-title" },
  ];
}
