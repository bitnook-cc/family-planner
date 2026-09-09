import { useState } from "react";
import type { FormEvent } from "react";
import { BellRing, KeyRound, LockKeyhole, LogOut, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { CalendarConnectionPanel } from "../calendar/CalendarConnectionPanel";
import { HouseholdProfilesPanel } from "../household/HouseholdProfilesPanel";
import { useAlertSound } from "../reminders/AlertSoundContext";
import { WeatherSettings } from "../weather/WeatherSettings";
import { PwaInstallSettings } from "./PwaInstallSettings";
import { PushNotificationSettings } from "./PushNotificationSettings";
import { GooglePhotosSettings } from "../photos/GooglePhotosSettings";
import { CalendarSourcesPanel } from "../calendar/CalendarSourcesPanel";
import { HouseholdPreferences } from "../household/HouseholdPreferences";
import { DeviceCacheSettings } from "./DeviceCacheSettings";
import { WallDisplaySettings } from "../display/WallDisplay";
import { TravelSettings } from "../travel/TravelSettings";
import {
  hasSettingsPin,
  removeSettingsPin,
  saveSettingsPin,
  verifySettingsPin,
} from "./settingsPin";

function PinInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id}>
      <span>{label}</span>
      <input
        autoComplete="off"
        id={id}
        inputMode="numeric"
        maxLength={6}
        pattern="[0-9]*"
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
      />
    </label>
  );
}

function SettingsUnlock({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecking(true);
    setError(null);
    if (await verifySettingsPin(pin)) {
      onUnlock();
    } else {
      setError("That PIN is not correct.");
      setPin("");
    }
    setChecking(false);
  }

  return (
    <div className="focused-page settings-unlock-page">
      <section className="panel settings-unlock-card">
        <span className="settings-lock-icon">
          <LockKeyhole size={26} aria-hidden="true" />
        </span>
        <p className="section-eyebrow">Protected settings</p>
        <h2>Enter the settings PIN</h2>
        <p>This keeps account and calendar controls away from accidental taps on the wall display.</p>
        <form onSubmit={(event) => void submit(event)}>
          <PinInput id="settings-unlock-pin" label="PIN" value={pin} onChange={setPin} />
          <button disabled={checking || pin.length < 4} type="submit">
            {checking ? "Checking…" : "Unlock settings"}
          </button>
        </form>
        {error ? <p className="settings-error" role="alert">{error}</p> : null}
      </section>
    </div>
  );
}

function SettingsContent({
  pinEnabled,
  onPinEnabledChange,
  onLock,
}: {
  pinEnabled: boolean;
  onPinEnabledChange: (enabled: boolean) => void;
  onLock: () => void;
}) {
  const { user, signOut } = useAuth();
  const { audioReady, soundEnabled, setSoundEnabled, testSound, unlockAudio } = useAlertSound();
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinMessage, setPinMessage] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [testingSound, setTestingSound] = useState(false);
  const [soundTestMessage, setSoundTestMessage] = useState<string | null>(null);

  async function playTestSound() {
    setTestingSound(true);
    setSoundTestMessage(null);
    const played = await testSound();
    setSoundTestMessage(played
      ? "Test notification played."
      : "This browser could not play the test notification.");
    setTestingSound(false);
  }

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPinMessage(null);
    if (!/^\d{4,6}$/.test(pin)) {
      setPinMessage("Use a 4–6 digit PIN.");
      return;
    }
    if (pin !== confirmation) {
      setPinMessage("The PINs do not match.");
      return;
    }
    setSavingPin(true);
    await saveSettingsPin(pin);
    setPin("");
    setConfirmation("");
    setSavingPin(false);
    onPinEnabledChange(true);
    setPinMessage(pinEnabled ? "PIN updated." : "Settings PIN enabled.");
  }

  return (
    <div className="focused-page settings-page">
      <div className="settings-heading">
        <div>
          <p className="section-eyebrow">Household administration</p>
          <h2>Settings</h2>
        </div>
        {pinEnabled ? (
          <button className="secondary-button" onClick={onLock} type="button">
            <LockKeyhole size={17} aria-hidden="true" />
            Lock now
          </button>
        ) : null}
      </div>

      <nav className="settings-section-nav" aria-label="Settings sections">
        <a href="#household-settings">Household</a>
        <a href="#connection-settings">Connections</a>
        <a href="#device-settings">This device</a>
      </nav>

      <section className="settings-group" id="household-settings" aria-label="Household settings">
        <h3>Household</h3>
        <p>Shared profiles, calendar preferences, location and travel.</p>
        <HouseholdProfilesPanel />
        <HouseholdPreferences />
        <WeatherSettings />
        <TravelSettings />
      </section>

      <section className="settings-group" id="connection-settings" aria-label="Connection settings">
        <h3>Connections and account</h3>
        <p>Manage Google services and your signed-in account.</p>
      <section className="panel settings-section">
        <div className="settings-section-heading">
          <span><ShieldCheck size={21} aria-hidden="true" /></span>
          <div>
            <p className="section-eyebrow">Integration</p>
            <h3>Calendars</h3>
          </div>
        </div>
        <CalendarConnectionPanel variant="settings" />
        <CalendarSourcesPanel />
      </section>

      <GooglePhotosSettings />
      <section className="panel settings-section settings-account-section">
        <div>
          <p className="section-eyebrow">Adult account</p>
          <h3>{user?.email ?? "Demo mode"}</h3>
        </div>
        <button
          className="danger-button"
          onClick={() => {
            setAccountError(null);
            void signOut().catch(() => setAccountError("Sign out failed. Please try again."));
          }}
          type="button"
        >
          <LogOut size={17} aria-hidden="true" />
          Sign out
        </button>
        {accountError ? <p className="settings-error" role="alert">{accountError}</p> : null}
      </section>
      </section>

      <section className="settings-group" id="device-settings" aria-label="Device settings">
        <h3>This device</h3>
        <p>Display, installation, alerts, local PIN and cached data.</p>
      <WallDisplaySettings />
      <DeviceCacheSettings />
      <PwaInstallSettings />

      <PushNotificationSettings />

      <section className="panel settings-section">
        <div className="settings-section-heading">
          <span><BellRing size={21} aria-hidden="true" /></span>
          <div>
            <p className="section-eyebrow">On this device</p>
            <h3>Audible reminder alerts</h3>
          </div>
        </div>
        <p>
          When a reminder becomes due, Homebase repeats a notification sound until someone
          acknowledges it. This preference applies only to this device.
        </p>
        <div className="alert-sound-setting">
          <button
            aria-pressed={soundEnabled}
            className={soundEnabled ? "enabled" : ""}
            onClick={() => void setSoundEnabled(!soundEnabled)}
            type="button"
          >
            {soundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            {soundEnabled ? "Sound on" : "Sound off"}
          </button>
          {soundEnabled && !audioReady ? (
            <button className="secondary-button" onClick={() => void unlockAudio()} type="button">
              Enable sound now
            </button>
          ) : null}
          <button
            aria-label="Test notification sound"
            className="secondary-button"
            disabled={testingSound}
            onClick={() => void playTestSound()}
            type="button"
          >
            <BellRing size={17} aria-hidden="true" />
            {testingSound ? "Testing…" : "Test notification"}
          </button>
          <span>{soundEnabled ? audioReady ? "Ready to play" : "Waiting for a tap" : "Alerts remain visible"}</span>
        </div>
        {soundTestMessage ? <p className="settings-message" role="status">{soundTestMessage}</p> : null}
      </section>

      <section className="panel settings-section">
        <div className="settings-section-heading">
          <span><KeyRound size={21} aria-hidden="true" /></span>
          <div>
            <p className="section-eyebrow">On this device</p>
            <h3>{pinEnabled ? "Change settings PIN" : "Protect settings with a PIN"}</h3>
          </div>
        </div>
        <p>
          Optional local protection for the kitchen display. This is a convenience lock, not a
          replacement for the adult Google account.
        </p>
        <form className="settings-pin-form" onSubmit={(event) => void submitPin(event)}>
          <PinInput id="new-settings-pin" label="New PIN" value={pin} onChange={setPin} />
          <PinInput
            id="confirm-settings-pin"
            label="Confirm PIN"
            value={confirmation}
            onChange={setConfirmation}
          />
          <div className="settings-form-actions">
            <button disabled={savingPin} type="submit">
              {savingPin ? "Saving…" : pinEnabled ? "Update PIN" : "Enable PIN"}
            </button>
            {pinEnabled ? (
              <button
                className="secondary-button"
                onClick={() => {
                  removeSettingsPin();
                  onPinEnabledChange(false);
                  setPinMessage("Settings PIN disabled.");
                }}
                type="button"
              >
                Disable PIN
              </button>
            ) : null}
          </div>
        </form>
        {pinMessage ? <p className="settings-message" role="status">{pinMessage}</p> : null}
      </section>


      </section>
    </div>
  );
}

export function SettingsPage() {
  const [pinEnabled, setPinEnabled] = useState(hasSettingsPin);
  const [unlocked, setUnlocked] = useState(() => !hasSettingsPin());

  if (pinEnabled && !unlocked) {
    return <SettingsUnlock onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <SettingsContent
      onLock={() => setUnlocked(false)}
      onPinEnabledChange={(enabled) => {
        setPinEnabled(enabled);
        if (!enabled) setUnlocked(true);
      }}
      pinEnabled={pinEnabled}
    />
  );
}
