import { useCallback, useEffect, useRef, useState } from "react";
import { Images, X } from "lucide-react";
import {
  listGooglePhotosMedia,
  loadGooglePhotosImage,
} from "../../integrations/googlePhotos";
import type { GooglePhotosMediaItem } from "../../integrations/googlePhotos";
import { useHousehold } from "../household/HouseholdContext";
import {
  getPictureModeSettings,
  pictureModeSettingsEvent,
  startPictureModeEvent,
} from "./pictureModeSettings";
import type { PictureModeSettings } from "./pictureModeSettings";

interface MediaCache {
  householdId: string;
  sourceId: string;
  loadedAt: number;
  items: GooglePhotosMediaItem[];
}

function shuffled<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function formattedClock(now: Date) {
  return new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit" }).format(now);
}

function formattedDate(now: Date) {
  return new Intl.DateTimeFormat("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}

export function PictureMode() {
  const { household } = useHousehold();
  const [settings, setSettings] = useState<PictureModeSettings>(getPictureModeSettings);
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoKey, setPhotoKey] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const cache = useRef<MediaCache | null>(null);
  const queue = useRef<GooglePhotosMediaItem[]>([]);
  const queueIndex = useRef(0);
  const activeRef = useRef(false);
  const photoUrlRef = useRef<string | null>(null);

  const close = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    setError(null);
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = null;
    setPhotoUrl(null);
  }, []);

  const loadNextPhoto = useCallback(async () => {
    if (!household || queue.current.length === 0) return;
    const item = queue.current[queueIndex.current % queue.current.length];
    queueIndex.current += 1;
    const blob = await loadGooglePhotosImage(household.id, item.mediaToken);
    if (!activeRef.current) return;
    const nextUrl = URL.createObjectURL(blob);
    const previous = photoUrlRef.current;
    photoUrlRef.current = nextUrl;
    setPhotoUrl(nextUrl);
    setPhotoKey((value) => value + 1);
    if (previous) window.setTimeout(() => URL.revokeObjectURL(previous), 1_500);
  }, [household]);

  const refreshQueue = useCallback(async (force = false) => {
    if (!household) return;
    const sourceId = settings.mediaSourceId;
    const cached = cache.current;
    const items = !force && cached &&
        cached.householdId === household.id &&
        cached.sourceId === sourceId &&
        Date.now() - cached.loadedAt < 45 * 60_000
      ? cached.items
      : await listGooglePhotosMedia(
          household.id,
          sourceId === "all" ? undefined : sourceId,
        );
    if (!items.length) throw new Error("No pictures are available from the selected albums.");
    cache.current = { householdId: household.id, sourceId, loadedAt: Date.now(), items };
    queue.current = shuffled(items);
    queueIndex.current = 0;
  }, [household, settings.mediaSourceId]);

  const start = useCallback(async () => {
    if (!household || activeRef.current) return;
    activeRef.current = true;
    setActive(true);
    setLoading(true);
    setError(null);
    try {
      await refreshQueue();
      await loadNextPhoto();
    } catch (caught) {
      if (!activeRef.current) return;
      setError(caught instanceof Error ? caught.message : "Pictures could not be loaded.");
    } finally {
      if (activeRef.current) setLoading(false);
    }
  }, [household, loadNextPhoto, refreshQueue]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<PictureModeSettings>).detail;
      setSettings(detail ?? getPictureModeSettings());
      cache.current = null;
    };
    const startNow = () => void start();
    window.addEventListener(pictureModeSettingsEvent, update);
    window.addEventListener(startPictureModeEvent, startNow);
    return () => {
      window.removeEventListener(pictureModeSettingsEvent, update);
      window.removeEventListener(startPictureModeEvent, startNow);
    };
  }, [start]);

  useEffect(() => {
    if (!settings.enabled || !household) return;
    let timer = window.setTimeout(() => void start(), settings.inactivityMinutes * 60_000);
    const reset = () => {
      if (activeRef.current) {
        close();
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void start(), settings.inactivityMinutes * 60_000);
    };
    const resume = () => {
      if (document.visibilityState === "visible") reset();
    };
    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((event) => window.addEventListener(event, reset, { passive: true }));
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
      document.removeEventListener("visibilitychange", resume);
    };
  }, [close, household, settings.enabled, settings.inactivityMinutes, start]);

  useEffect(() => {
    if (!active || !photoUrl || error) return;
    const timer = window.setInterval(() => {
      void loadNextPhoto().catch(async () => {
        try {
          await refreshQueue(true);
          await loadNextPhoto();
        } catch {
          cache.current = null;
          setError("The slideshow paused because the next picture could not be loaded.");
        }
      });
    }, settings.slideSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [active, error, loadNextPhoto, photoUrl, refreshQueue, settings.slideSeconds]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      void refreshQueue(true).catch(() => undefined);
    }, 45 * 60_000);
    return () => window.clearInterval(timer);
  }, [active, refreshQueue]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [active]);

  useEffect(() => () => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
  }, []);

  if (!active) return null;

  return (
    <section
      aria-label="Picture mode"
      aria-modal="true"
      className="picture-mode"
      onPointerDown={close}
      role="dialog"
    >
      {photoUrl ? (
        <img className="picture-mode-photo" key={photoKey} src={photoUrl} alt="" />
      ) : null}
      <div className="picture-mode-shade" />
      <div className="picture-mode-clock">
        <time dateTime={now.toISOString()}>{formattedClock(now)}</time>
        <span>{formattedDate(now)}</span>
      </div>
      <button aria-label="Exit picture mode" className="picture-mode-close" onClick={close} type="button">
        <X size={22} aria-hidden="true" />
      </button>
      {loading ? (
        <div className="picture-mode-message" role="status">
          <span className="startup-spinner" aria-hidden="true" />
          <p>Preparing your pictures…</p>
        </div>
      ) : null}
      {error ? (
        <div className="picture-mode-message" role="alert">
          <Images size={34} aria-hidden="true" />
          <p>{error}</p>
          <button onClick={close} type="button">Return to Homebase</button>
        </div>
      ) : null}
    </section>
  );
}
