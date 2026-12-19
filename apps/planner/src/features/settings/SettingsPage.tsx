import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BellRing, CalendarDays, KeyRound, Link2, LockKeyhole, LogOut, Smartphone, UserRound } from "lucide-react";
import { PageHeader } from "../../components/PageHeader";
import { useAuth } from "../auth/AuthContext";
import { CalendarListPanel } from "../calendar/CalendarListPanel";
import { GoogleAccountPanel } from "../calendar/GoogleAccountPanel";
import { useGoogleCalendar } from "../calendar/GoogleCalendarContext";
import { PhoneOptionsPanel } from "../calendar/PhoneOptionsPanel";
import { HouseholdProfilesPanel } from "../household/HouseholdProfilesPanel";
import { useAlertSound } from "../reminders/AlertSoundContext";
import { WeatherSettings } from "../weather/WeatherSettings";
import { PwaInstallSettings } from "./PwaInstallSettings";
import { PushNotificationSettings } from "./PushNotificationSettings";
import { HouseholdPreferences } from "../household/HouseholdPreferences";
import { DeviceCacheSettings } from "./DeviceCacheSettings";
import { WallDisplaySettings } from "../display/WallDisplay";
import { DashboardSettings } from "../today/DashboardSettings";
import { RecipeUnitsSettings } from "../meals/RecipeUnitsSettings";
import { TravelSettings } from "../travel/TravelSettings";
import { AppearanceSettings } from "../shell/appearance";
import { ConfirmButton, SettingsCard, SettingsStatus } from "./SettingsCard";
import { SetupChecklist } from "./SetupChecklist";
import {
  hasSettingsPin,
  removeSettingsPin,
  saveSettingsPin,
  verifySettingsPin,
} from "./settingsPin";

const sections = [
  { id: "household-settings", label: "Household" },
  { id: "connection-settings", label: "Connections" },
  { id: "device-settings", label: "This device" },
] as const;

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
    <label className="field" htmlFor={id}>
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
    <div className="page settings-unlock-page">
      <section className="panel settings-unlock-card" aria-labelledby="settings-unlock-title">
        <span className="settings-lock-icon">
          <LockKeyhole size={26} aria-hidden="true" />
        </span>
        <h1 id="settings-unlock-title">Settings are locked</h1>
        <p>Enter the PIN to change household and device settings.</p>
        <form onSubmit={(event) => void submit(event)}>
          <PinInput id="settings-unlock-pin" label="PIN" value={pin} onChange={setPin} />
          <button className="btn btn-lg" disabled={checking || pin.length < 4} type="submit">
            {checking ? "Checking…" : "Unlock settings"}
          </button>
        </form>
        {error ? <p className="settings-error" role="alert">{error}</p> : null}
      </section>
    </div>
  );
}

/** Highlights the group currently on screen in the sticky section bar. */
function useActiveSection() {
  const [active, setActive] = useState<string>(sections[0].id);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
      const first = sections.find((section) => visible.get(section.id));
      if (first) setActive(first.id);
    }, { rootMargin: "-90px 0px -55% 0px" });
    for (const section of sections) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);
  return [active, setActive] as const;
}

function AlertSoundSettings() {
  const { audioReady, soundEnabled, setSoundEnabled, testSound, unlockAudio } = useAlertSound();
  const [testingSound, setTestingSound] = useState(false);
  const [soundTestMessage, setSoundTestMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function playTestSound() {
    setTestingSound(true);
    setSoundTestMessage(null);
    const played = await testSound();
    setSoundTestMessage(played
      ? { text: "Test notification played.", error: false }
      : { text: "This browser could not play the test notification.", error: true });
    setTestingSound(false);
  }

  return (
    <SettingsCard
      description="Alerted tasks chime on the wall until someone marks them done."
      icon={<BellRing size={20} />}
      title="Reminder sound" tone="reminders"
      titleId="alert-sound-title"
    >
      <div className="setting-row">
        <div className="setting-row-text">
          <strong id="alert-sound-label">Play sound on this device</strong>
          <small>{soundEnabled ? audioReady ? "Ready to play" : "Waiting for a tap to allow sound" : "Alerts still appear on screen"}</small>
        </div>
        <button
          aria-checked={soundEnabled}
          aria-labelledby="alert-sound-label"
          className="switch"
          onClick={() => void setSoundEnabled(!soundEnabled)}
          role="switch"
          type="button"
        />
      </div>
      <div className="settings-actions">
        {soundEnabled && !audioReady ? (
          <button className="btn btn-secondary" onClick={() => void unlockAudio()} type="button">
            Allow sound now
          </button>
        ) : null}
        <button
          aria-label="Test notification sound"
          className="btn btn-secondary"
          disabled={testingSound}
          onClick={() => void playTestSound()}
          type="button"
        >
          <BellRing size={17} aria-hidden="true" />
          {testingSound ? "Testing…" : "Play a test"}
        </button>
      </div>
      <SettingsStatus error={soundTestMessage?.error} message={soundTestMessage?.text ?? null} />
    </SettingsCard>
  );
}

function PinSettings({
  pinEnabled,
  onPinEnabledChange,
}: {
  pinEnabled: boolean;
  onPinEnabledChange: (enabled: boolean) => void;
}) {
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinMessage, setPinMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPinMessage(null);
    if (!/^\d{4,6}$/.test(pin)) {
      setPinMessage({ text: "Use a 4–6 digit PIN.", error: true });
      return;
    }
    if (pin !== confirmation) {
      setPinMessage({ text: "The PINs do not match.", error: true });
      return;
    }
    setSavingPin(true);
    await saveSettingsPin(pin);
    setPin("");
    setConfirmation("");
    setSavingPin(false);
    onPinEnabledChange(true);
    setPinMessage({ text: pinEnabled ? "PIN updated." : "Settings PIN enabled.", error: false });
  }

  return (
    <SettingsCard
      description={pinEnabled
        ? "Settings are locked with a PIN on this device."
        : "Keep settings away from accidental taps on the wall display."}
      icon={<KeyRound size={20} />}
      title={pinEnabled ? "Change settings PIN" : "Settings PIN"}
      titleId="settings-pin-title"
    >
      <form className="settings-pin-form" onSubmit={(event) => void submitPin(event)}>
        <div className="form-row">
          <PinInput id="new-settings-pin" label="New PIN" value={pin} onChange={setPin} />
          <PinInput id="confirm-settings-pin" label="Confirm PIN" value={confirmation} onChange={setConfirmation} />
        </div>
        <div className="settings-actions">
          <button className="btn" disabled={savingPin || !pin} type="submit">
            {savingPin ? "Saving…" : pinEnabled ? "Update PIN" : "Turn on PIN"}
          </button>
          {pinEnabled ? (
            <ConfirmButton
              confirmLabel="Tap again to turn off"
              onConfirm={() => {
                removeSettingsPin();
                onPinEnabledChange(false);
                setPinMessage({ text: "Settings PIN turned off.", error: false });
              }}
            >
              Turn off PIN
            </ConfirmButton>
          ) : null}
        </div>
      </form>
      <SettingsStatus error={pinMessage?.error} message={pinMessage?.text ?? null} />
    </SettingsCard>
  );
}

function AccountSettings() {
  const { user, signOut } = useAuth();
  const [accountError, setAccountError] = useState<string | null>(null);
  return (
    <SettingsCard
      className="account-settings"
      description={user?.email ?? "Demo mode: no account is signed in."}
      icon={<UserRound size={20} />}
      title="Account" tone="accent"
      titleId="account-settings-title"
    >
      <div className="settings-actions">
        <ConfirmButton
          confirmHint="This device will return to the sign-in screen."
          confirmLabel="Tap again to sign out"
          icon={<LogOut size={17} aria-hidden="true" />}
          onConfirm={() => {
            setAccountError(null);
            void signOut().catch(() => setAccountError("Sign out failed. Please try again."));
          }}
        >
          Sign out
        </ConfirmButton>
      </div>
      <SettingsStatus error message={accountError} />
    </SettingsCard>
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
  const [active, setActive] = useActiveSection();
  const { connection } = useGoogleCalendar();
  const calendarReady = Boolean(connection?.connected && connection.defaultCalendarId);

  return (
    <div className="page settings-page">
      <PageHeader
        actions={pinEnabled ? (
          <button className="btn btn-secondary" onClick={onLock} type="button">
            <LockKeyhole size={17} aria-hidden="true" />
            Lock now
          </button>
        ) : null}
        title="Settings"
      />

      <SetupChecklist />

      <nav className="settings-section-nav segmented" aria-label="Settings sections">
        {sections.map((section) => (
          <a
            aria-current={active === section.id ? "location" : undefined}
            className={active === section.id ? "active" : undefined}
            href={`#${section.id}`}
            key={section.id}
            onClick={() => setActive(section.id)}
          >
            {section.label}
          </a>
        ))}
      </nav>

      <section className="settings-group" id="household-settings" aria-label="Household settings">
        <h2>Household</h2>
        <div className="settings-cards">
          <HouseholdProfilesPanel />
          <HouseholdPreferences />
          <WeatherSettings />
          <TravelSettings />
        </div>
      </section>

      <section className="settings-group" id="connection-settings" aria-label="Connection settings">
        <h2>Connections and account</h2>
        <div className="settings-cards">
          <SettingsCard
            description="Tap a calendar to say whose it is."
            icon={<CalendarDays size={20} />}
            title="Calendars" tone="calendar"
            titleId="calendar-settings-title"
            wide
          >
            <CalendarListPanel />
          </SettingsCard>
          <SettingsCard
            icon={<Link2 size={20} />}
            title="Google account" tone="calendar"
            titleId="google-account-title"
          >
            <GoogleAccountPanel />
          </SettingsCard>
          {calendarReady ? (
            <SettingsCard
              description="Through Google Calendar, on everyone’s own devices."
              icon={<Smartphone size={20} />}
              title="Phones & watches" tone="calendar"
              titleId="phones-settings-title"
            >
              <PhoneOptionsPanel />
            </SettingsCard>
          ) : null}
          <AccountSettings />
        </div>
      </section>

      <section className="settings-group" id="device-settings" aria-label="Device settings">
        <h2>This device</h2>
        <div className="settings-cards">
          <AppearanceSettings />
          <WallDisplaySettings />
          <DashboardSettings />
          <RecipeUnitsSettings />
          <AlertSoundSettings />
          <PushNotificationSettings />
          <PwaInstallSettings />
          <PinSettings onPinEnabledChange={onPinEnabledChange} pinEnabled={pinEnabled} />
          <DeviceCacheSettings />
        </div>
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
