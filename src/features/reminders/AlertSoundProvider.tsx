import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDebugMount } from "../../lib/debug";
import type { ReactNode } from "react";
import { BellRing, Check, Volume2, VolumeX } from "lucide-react";
import { Avatar, personStyle } from "../../components/people";
import { useHousehold } from "../household/HouseholdContext";
import { profileOrHousehold, usePlannerProfiles } from "../household/profilePresentation";
import { AlertSoundContext } from "./AlertSoundContext";
import type { AlertSoundContextValue } from "./AlertSoundContext";
import { useResponsibilities } from "../responsibilities/ResponsibilitiesContext";
import { formatClock } from "../tasks/taskFormat";
import { taskAlertIsDue } from "./alertSchedule";
import { useDialog } from "../../lib/useDialog";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";

const soundPreferenceKey = "homebase:audible-alerts:v1";
const repeatIntervalMs = 4_000;

function readSoundPreference() {
  try {
    return localStorage.getItem(soundPreferenceKey) !== "off";
  } catch {
    return true;
  }
}

function saveSoundPreference(enabled: boolean) {
  try {
    localStorage.setItem(soundPreferenceKey, enabled ? "on" : "off");
  } catch {
    // The preference is best-effort and remains active for this session.
  }
}

function audioContextConstructor() {
  return window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

function playAlertTone(context: AudioContext) {
  const start = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.18, start + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.8);
  gain.connect(context.destination);

  for (const [offset, frequency] of [[0, 784], [0.2, 988], [0.42, 784]] as const) {
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, start + offset);
    oscillator.connect(gain);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.18);
  }
}

function AlertOverlay({
  activeIds,
  audioReady,
  soundEnabled,
  onEnableSound,
}: {
  activeIds: string[];
  audioReady: boolean;
  soundEnabled: boolean;
  onEnableSound: () => void;
}) {
  const { tasks, toggleTask } = useResponsibilities();
  const { byId } = usePlannerProfiles();
  const reminder = activeIds.length
    ? tasks.find((candidate) => candidate.id === activeIds[0])
    : null;
  const dialogRef = useDialog(() => undefined, true, Boolean(reminder));
  if (!reminder) return null;
  const people = reminder.profileIds.map((id) => profileOrHousehold(byId, id));

  const time = formatClock(reminder.dueTime);

  return (
    <ModalBackdrop alert>
      <section
        ref={dialogRef}
        aria-describedby="active-alert-details"
        aria-label={`Reminder: ${reminder.title}`}
        aria-live="assertive"
        aria-modal="true"
        className="active-alert"
        role="alertdialog"
      >
        <span className="active-alert-icon" aria-hidden="true"><BellRing size={40} /></span>
        <p className="active-alert-eyebrow">
          Reminder{activeIds.length > 1 ? ` · 1 of ${activeIds.length}` : ""}
        </p>
        <h2>{reminder.title}</h2>
        <div className="active-alert-details" id="active-alert-details">
          <span className="active-alert-time">{time}</span>
          {people.length ? (
            <span className="active-alert-people">
              {people.map((person) => (
                <span className="active-alert-person" key={person.id} style={personStyle(person.colour)}>
                  <Avatar profile={person} />{person.name}
                </span>
              ))}
            </span>
          ) : <span className="active-alert-people">Everyone</span>}
          {reminder.notes ? <p className="active-alert-notes">{reminder.notes}</p> : null}
        </div>
        <button
          className="acknowledge-alert-button"
          onClick={() => void toggleTask(reminder.id)}
          type="button"
        >
          <Check size={24} aria-hidden="true" />
          Done
        </button>
        {!soundEnabled || !audioReady ? (
          <button className="btn btn-ghost alert-sound-button" onClick={onEnableSound} type="button">
            {soundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            {soundEnabled ? "Enable sound" : "Turn on sound"}
          </button>
        ) : (
          <p className="alert-sound-status"><Volume2 size={16} aria-hidden="true" />Chimes until it’s done</p>
        )}
      </section>
    </ModalBackdrop>
  );
}

export function AlertSoundProvider({ children }: { children: ReactNode }) {
  useDebugMount("AlertSoundProvider");
  const { household } = useHousehold();
  const { tasks } = useResponsibilities();
  const [soundEnabled, setSoundEnabledState] = useState(readSoundPreference);
  const [audioReady, setAudioReady] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const audioRef = useRef<AudioContext | null>(null);
  const timezone = household?.timezone ?? "Australia/Sydney";
  const activeIds = tasks
    .filter((task) => taskAlertIsDue(task, now, timezone))
    .sort((left, right) =>
      `${left.occurrenceDate}:${left.dueTime}`.localeCompare(`${right.occurrenceDate}:${right.dueTime}`))
    .map((task) => task.id);
  const activeKey = activeIds.join(":");

  const unlockAudio = useCallback(async () => {
    const Constructor = audioContextConstructor();
    if (!Constructor) return false;
    const context = audioRef.current ?? new Constructor();
    audioRef.current = context;
    try {
      if (context.state === "suspended") await context.resume();
      const ready = context.state === "running";
      setAudioReady(ready);
      return ready;
    } catch {
      setAudioReady(false);
      return false;
    }
  }, []);

  const setSoundEnabled = useCallback(async (enabled: boolean) => {
    setSoundEnabledState(enabled);
    saveSoundPreference(enabled);
    if (!enabled) {
      setAudioReady(false);
      if (audioRef.current?.state === "running") await audioRef.current.suspend();
      return;
    }
    await unlockAudio();
  }, [unlockAudio]);

  const testSound = useCallback(async () => {
    const ready = await unlockAudio();
    const context = audioRef.current;
    if (!ready || !context) return false;
    playAlertTone(context);
    return true;
  }, [unlockAudio]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!soundEnabled || audioReady) return;
    const unlock = () => void unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [audioReady, soundEnabled, unlockAudio]);

  useEffect(() => {
    const context = audioRef.current;
    if (!activeKey || !soundEnabled || !audioReady || !context) return;
    playAlertTone(context);
    const interval = window.setInterval(() => playAlertTone(context), repeatIntervalMs);
    return () => window.clearInterval(interval);
  }, [activeKey, audioReady, soundEnabled]);

  useEffect(() => () => {
    const context = audioRef.current;
    audioRef.current = null;
    if (context) void context.close();
  }, []);

  const value = useMemo<AlertSoundContextValue>(() => ({
    soundEnabled,
    audioReady,
    setSoundEnabled,
    unlockAudio,
    testSound,
  }), [audioReady, setSoundEnabled, soundEnabled, testSound, unlockAudio]);

  return (
    <AlertSoundContext.Provider value={value}>
      {children}
      <AlertOverlay
        activeIds={activeIds}
        audioReady={audioReady}
        onEnableSound={() => void setSoundEnabled(true)}
        soundEnabled={soundEnabled}
      />
    </AlertSoundContext.Provider>
  );
}
