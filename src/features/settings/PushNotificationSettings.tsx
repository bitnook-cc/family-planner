import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, RefreshCw, Smartphone } from "lucide-react";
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

  const unavailable = unavailableMessage(status);
  return (
    <section className="panel settings-section push-settings">
      <div className="settings-section-heading">
        <span><Smartphone size={21} aria-hidden="true" /></span>
        <div><p className="section-eyebrow">On this device</p><h3>Phone and watch notifications</h3></div>
      </div>
      <p>
        Receive task notifications when Homebase is closed. A paired watch may mirror the phone
        notification according to its system settings.
      </p>
      {viewState === "loading" ? <p className="settings-message" role="status">Checking notification support…</p> : null}
      {viewState !== "loading" && unavailable ? <p className="settings-message">{unavailable}</p> : null}
      {viewState !== "loading" && !unavailable ? (
        <div className="push-setting-controls">
          <button
            aria-pressed={status.registered}
            className={status.registered ? "enabled" : ""}
            disabled={viewState === "saving"}
            onClick={() => void (status.registered ? disable() : enable())}
            type="button"
          >
            {status.registered ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
            {status.registered ? "Notifications on" : "Enable notifications"}
          </button>
          <button aria-label="Refresh notification status" className="secondary-button" disabled={viewState === "saving"} onClick={() => void refresh()} type="button">
            <RefreshCw size={17} aria-hidden="true" />Refresh
          </button>
        </div>
      ) : null}
      {status.registered ? (
        <fieldset className="push-preferences">
          <legend>Notify this device about</legend>
          <label><input checked={status.preferences.leaveTime === true} disabled={viewState === "saving"} onChange={(event) => void setPreference("leaveTime", event.target.checked)} type="checkbox" /><span><strong>Time to leave for calendar events</strong><small>Opt-in driving estimates from the household location. Also enable “Travel and leave-by times” in Settings; background delivery requires the server schedule.</small></span></label>
          <label><input checked={status.preferences.taskAssignments} disabled={viewState === "saving"} onChange={(event) => void setPreference("taskAssignments", event.target.checked)} type="checkbox" /><span><strong>New task assignments</strong><small>When another adult assigns a task to your profile.</small></span></label>
          <label><input checked={status.preferences.taskDue} disabled={viewState === "saving"} onChange={(event) => void setPreference("taskDue", event.target.checked)} type="checkbox" /><span><strong>Assigned tasks becoming due</strong><small>Uses the task’s household-local due time.</small></span></label>
          <label><input checked={status.preferences.householdTasks} disabled={viewState === "saving"} onChange={(event) => void setPreference("householdTasks", event.target.checked)} type="checkbox" /><span><strong>Unassigned household tasks</strong><small>Off by default to avoid notifying every adult unnecessarily.</small></span></label>
        </fieldset>
      ) : null}
      {message ? <p className={viewState === "error" ? "settings-error" : "settings-message"} role={viewState === "error" ? "alert" : "status"}>{message}</p> : null}
      <p className="settings-footnote">System Focus, Do Not Disturb, browser, and watch settings can silence or redirect delivery. Homebase cannot force a repeating background sound.</p>
    </section>
  );
}
