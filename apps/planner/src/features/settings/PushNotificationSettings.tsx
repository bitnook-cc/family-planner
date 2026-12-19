import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, RefreshCw, Share2, Smartphone, Watch } from "lucide-react";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushRegistrationStatus,
  updatePushPreferences,
} from "../../integrations/pushNotifications";
import type {
  PushPreferences,
  PushRegistrationStatus,
} from "../../integrations/pushNotifications";
import { useHousehold } from "../household/HouseholdContext";
import { usePwaInstall } from "../install/PwaInstallContext";
import { SettingsCard } from "./SettingsCard";

type ViewState = "loading" | "ready" | "saving" | "error";

const initialStatus: PushRegistrationStatus = {
  supported: true,
  configured: true,
  permission: "default",
  registered: false,
  preferences: {
    taskAssignments: true,
    taskDue: true,
    householdTasks: false,
  },
};

function unavailableMessage(status: PushRegistrationStatus) {
  if (!status.supported) {
    return "This browser does not support Web Push. On iPhone, add Homebase to the Home Screen first.";
  }
  if (!status.configured) return "Push delivery has not been configured for this deployment yet.";
  if (status.permission === "denied") {
    return "Notifications are blocked in this device’s browser settings. Allow Homebase there, then refresh this status.";
  }
  return null;
}

export function PushNotificationSettings() {
  const { household } = useHousehold();
  const { installed, manualPlatform } = usePwaInstall();
  // iOS only offers Web Push to Home Screen apps (iOS 16.4+), so Safari tabs
  // get install steps instead of a button that cannot work.
  const needsHomeScreen = manualPlatform === "ios" && !installed;
  const [viewState, setViewState] = useState<ViewState>("loading");
  const [status, setStatus] = useState(initialStatus);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setViewState("loading");
    setMessage(null);
    try {
      setStatus(await getPushRegistrationStatus());
      setViewState("ready");
    } catch {
      setViewState("error");
      setMessage("Notification status could not be loaded.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getPushRegistrationStatus()
      .then((nextStatus) => {
        if (!active) return;
        setStatus(nextStatus);
        setViewState("ready");
      })
      .catch(() => {
        if (!active) return;
        setViewState("error");
        setMessage("Notification status could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, []);

  const enable = async () => {
    if (!household) return;
    setViewState("saving");
    setMessage(null);
    try {
      await enablePushNotifications(household.id, status.preferences);
      setMessage("Notifications enabled on this device.");
      setStatus(await getPushRegistrationStatus());
      setViewState("ready");
    } catch {
      setViewState("error");
      setMessage("Notifications could not be enabled. Check this device’s notification settings.");
    }
  };

  const disable = async () => {
    setViewState("saving");
    setMessage(null);
    try {
      await disablePushNotifications();
      setStatus((current) => ({ ...current, registered: false }));
      setMessage("Notifications disabled on this device.");
      setViewState("ready");
    } catch {
      setViewState("error");
      setMessage("Notifications could not be disabled.");
    }
  };

  const setPreference = async (name: keyof PushPreferences, enabled: boolean) => {
    if (!household) return;
    const previous = status.preferences;
    const preferences = { ...previous, [name]: enabled };
    setStatus((current) => ({ ...current, preferences }));
    setViewState("saving");
    setMessage(null);
    try {
      await updatePushPreferences(household.id, preferences);
      setViewState("ready");
      setMessage("Notification preferences saved.");
    } catch {
      setStatus((current) => ({ ...current, preferences: previous }));
      setViewState("error");
      setMessage("Notification preferences could not be saved.");
    }
  };

  const unavailable = needsHomeScreen ? null : unavailableMessage(status);
  const busy = viewState === "saving";
  const preferenceOptions: Array<{ name: keyof PushPreferences; title: string; hint: string }> = [
    { name: "taskAssignments", title: "New task assignments", hint: "When another adult assigns you a task." },
    { name: "taskDue", title: "Assigned tasks becoming due", hint: "At the task’s due time." },
    { name: "householdTasks", title: "Unassigned household tasks", hint: "Off by default so not every adult is notified." },
    { name: "leaveTime", title: "Time to leave for events", hint: "Needs leave-by times turned on for the household." },
  ];
  return (
    <SettingsCard
      className="push-settings"
      description="Task alerts on this phone or tablet, even when Homebase is closed."
      icon={<Smartphone size={20} />}
      title="Notifications" tone="reminders"
      titleId="push-settings-title"
    >
      {needsHomeScreen ? (
        <div className="push-ios-steps">
          <p className="settings-description">On iPhone and iPad, notifications work once Homebase is on your Home Screen:</p>
          <ol className="install-steps">
            <li>Tap <Share2 size={16} aria-label="Share" /> in Safari.</li>
            <li>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
            <li>Open Homebase from the new icon and turn on notifications here.</li>
          </ol>
        </div>
      ) : null}
      {!needsHomeScreen && viewState === "loading" ? <p className="settings-message" role="status">Checking notification support…</p> : null}
      {!needsHomeScreen && viewState !== "loading" && unavailable ? (
        <>
          <p className="notice warning">{unavailable}</p>
          {status.supported && status.configured && status.permission === "denied" ? (
            <div className="settings-actions">
              <button aria-label="Refresh notification status" className="btn btn-secondary" disabled={busy} onClick={() => void refresh()} type="button">
                <RefreshCw size={17} aria-hidden="true" />Check again
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {!needsHomeScreen && viewState !== "loading" && !unavailable ? (
        status.registered ? (
          <div className="setting-row push-state">
            <span className="push-state-icon"><Bell size={18} aria-hidden="true" /></span>
            <div className="setting-row-text">
              <strong>On for this device</strong>
              <small>Task alerts include Done and Snooze buttons where supported.</small>
            </div>
            <button className="btn btn-ghost" disabled={busy} onClick={() => void disable()} type="button">
              <BellOff size={17} aria-hidden="true" />Turn off
            </button>
          </div>
        ) : (
          <div className="settings-actions">
            <button className="btn" disabled={busy} onClick={() => void enable()} type="button">
              <Bell size={18} aria-hidden="true" />Enable notifications
            </button>
            <button aria-label="Refresh notification status" className="icon-btn" disabled={busy} onClick={() => void refresh()} title="Refresh status" type="button">
              <RefreshCw size={18} aria-hidden="true" />
            </button>
          </div>
        )
      ) : null}
      {status.registered && !needsHomeScreen ? (
        <fieldset className="push-preferences">
          <legend>Notify me about</legend>
          {preferenceOptions.map((option) => (
            <label className="check-row" key={option.name}>
              <input
                checked={option.name === "leaveTime" ? status.preferences.leaveTime === true : Boolean(status.preferences[option.name])}
                disabled={busy}
                onChange={(event) => void setPreference(option.name, event.target.checked)}
                type="checkbox"
              />
              <span><strong>{option.title}</strong><small>{option.hint}</small></span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <p className="push-watch-note">
        <Watch size={16} aria-hidden="true" />
        <span>Paired watches mirror phone notifications. On Wear OS you can tap Done or Snooze from your wrist.</span>
      </p>
      {message ? <p className={viewState === "error" ? "settings-error" : "settings-message"} role={viewState === "error" ? "alert" : "status"}>{message}</p> : null}
    </SettingsCard>
  );
}
