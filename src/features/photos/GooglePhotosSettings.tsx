import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Images,
  MonitorPlay,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  beginGooglePhotosConnection,
  disconnectGooglePhotos,
  getGooglePhotosStatus,
  pollGooglePhotosConnection,
} from "../../integrations/googlePhotos";
import type {
  GooglePhotosAuthorization,
  GooglePhotosStatus,
} from "../../integrations/googlePhotos";
import { isSupabaseConfigured } from "../../integrations/supabase/client";
import { useHousehold } from "../household/HouseholdContext";
import {
  getPictureModeSettings,
  requestPictureMode,
  savePictureModeSettings,
} from "./pictureModeSettings";
import type { PictureModeSettings } from "./pictureModeSettings";

const disconnectedStatus: GooglePhotosStatus = {
  configured: false,
  connected: false,
  mediaSourcesSet: false,
  mediaSources: [],
};

export function GooglePhotosSettings() {
  const { household } = useHousehold();
  const [status, setStatus] = useState<GooglePhotosStatus | null>(
    isSupabaseConfigured ? null : disconnectedStatus,
  );
  const [authorization, setAuthorization] = useState<GooglePhotosAuthorization | null>(null);
  const [settings, setSettings] = useState<PictureModeSettings>(getPictureModeSettings);
  const [busy, setBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateSettings = (next: PictureModeSettings) => {
    setSettings(next);
    savePictureModeSettings(next);
  };

  const refresh = useCallback(async (quiet = false) => {
    if (!household) return;
    if (!quiet) setBusy(true);
    setError(null);
    try {
      const next = await getGooglePhotosStatus(household.id);
      setStatus(next);
      setAuthorization(next.pendingAuthorization ?? null);
      if (
        settings.mediaSourceId !== "all" &&
        !next.mediaSources.some(({ id }) => id === settings.mediaSourceId)
      ) {
        updateSettings({ ...settings, mediaSourceId: "all" });
      }
      if (!quiet) setMessage(next.connected ? "Google Photos refreshed." : null);
    } catch {
      setStatus((current) => current ?? disconnectedStatus);
      if (!quiet) setError("Google Photos status could not be loaded.");
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [household, settings]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }
    if (!household) return;
    let active = true;
    void getGooglePhotosStatus(household.id)
      .then((next) => {
        if (active) {
          setStatus(next);
          setAuthorization(next.pendingAuthorization ?? null);
        }
      })
      .catch(() => {
        if (active) setError("Google Photos status could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [household]);

  useEffect(() => {
    if (!authorization || !household) return;
    let stopped = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const result = await pollGooglePhotosConnection(household.id, authorization.attemptId);
        if (stopped) return;
        setError(null);
        if (result.state === "connected") {
          setAuthorization(null);
          setStatus(result);
          setMessage("Google Photos connected. Choose the albums to display in Google Photos.");
          return;
        }
        if (result.state === "expired" || result.state === "denied") {
          setAuthorization(null);
          setError(result.state === "expired"
            ? "The connection code expired. Start again for a new code."
            : "Google Photos access was declined.");
          return;
        }
        timer = window.setTimeout(poll, result.intervalSeconds * 1000);
      } catch (caught) {
        if (stopped) return;
        if (new Date(authorization.expiresAt).getTime() <= Date.now()) {
          setAuthorization(null);
          setError("The connection code expired. Start again for a new code.");
          return;
        }
        setError(`${caught instanceof Error ? caught.message : "Google Photos authorization could not be checked."} Retrying…`);
        timer = window.setTimeout(poll, authorization.intervalSeconds * 1000);
      }
    };

    timer = window.setTimeout(poll, authorization.intervalSeconds * 1000);
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [authorization, household]);

  useEffect(() => {
    if (!status?.connected || status.mediaSourcesSet || !household) return;
    const timer = window.setInterval(() => void refresh(true), 8_000);
    return () => window.clearInterval(timer);
  }, [household, refresh, status?.connected, status?.mediaSourcesSet]);

  async function connect() {
    if (!household) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setAuthorization(await beginGooglePhotosConnection(household.id));
    } catch {
      setError("Google Photos connection could not be started.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!household) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await disconnectGooglePhotos(household.id));
      setAuthorization(null);
      setConfirmDisconnect(false);
      updateSettings({ ...settings, enabled: false, mediaSourceId: "all" });
      setMessage("Google Photos disconnected and picture mode disabled.");
    } catch {
      setError("Google Photos could not be disconnected.");
    } finally {
      setBusy(false);
    }
  }

  const filterableSources = status?.mediaSources.filter(({ id }) => id !== "highlights") ?? [];
  const ready = Boolean(status?.connected && status.mediaSourcesSet && status.mediaSources.length);

  return (
    <section className="panel settings-section photos-settings">
      <div className="settings-section-heading">
        <span><Images size={21} aria-hidden="true" /></span>
        <div>
          <p className="section-eyebrow">Ambient display</p>
          <h3>Picture mode</h3>
        </div>
      </div>
      <p>
        Turn the wall display into a Google Photos slideshow after a period of inactivity.
        Touching the screen returns to Homebase immediately.
      </p>

      {!status ? <p className="settings-muted" role="status">Checking Google Photos…</p> : null}
      {status && !status.configured ? (
        <div className="photos-connection-card">
          <div>
            <strong>Google Photos needs server configuration</strong>
            <span>Enable the Ambient API and add the limited-input OAuth client secrets.</span>
          </div>
        </div>
      ) : null}

      {status?.configured && !status.connected && !authorization ? (
        <div className="photos-connection-card">
          <div>
            <strong>Connect Google Photos</strong>
            <span>You’ll choose which albums or photo collections this household can display.</span>
          </div>
          <button disabled={busy} onClick={() => void connect()} type="button">
            {busy ? "Starting…" : "Connect"}
          </button>
        </div>
      ) : null}

      {authorization ? (
        <div className="photos-authorization" aria-live="polite">
          <p>On your phone or another browser, open Google and enter this code:</p>
          <strong aria-label={`Google Photos connection code ${authorization.userCode}`}>
            {authorization.userCode}
          </strong>
          <a href={authorization.verificationUrl} rel="noreferrer" target="_blank">
            Open Google Photos connection
            <ExternalLink size={16} aria-hidden="true" />
          </a>
          <span>Homebase will continue automatically after you approve access.</span>
        </div>
      ) : null}

      {status?.connected ? (
        <>
          <div className="photos-connection-card connected">
            <div>
              <strong>{status.displayName ?? "Homebase picture mode"}</strong>
              <span>
                {status.providerEmail ? `${status.providerEmail} · ` : ""}
                {status.mediaSourcesSet
                  ? `${status.mediaSources.length} photo source${status.mediaSources.length === 1 ? "" : "s"} selected`
                  : "Waiting for album selection in Google Photos"}
              </span>
            </div>
            <div className="photos-connection-actions">
              {status.settingsUri ? (
                <a href={status.settingsUri} rel="noreferrer" target="_blank">
                  Manage albums
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              ) : null}
              <button
                aria-label="Refresh Google Photos albums"
                className="secondary-button"
                disabled={busy}
                onClick={() => void refresh()}
                type="button"
              >
                <RefreshCw size={16} aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>

          {status.settingsUri ? (
            <div className="photos-settings-fallback">
              <QRCodeSVG
                aria-label="QR code for Google Photos album settings"
                bgColor="#ffffff"
                fgColor="#17362f"
                level="M"
                role="img"
                size={156}
                title="Scan to choose Google Photos albums"
                value={status.settingsUri}
              />
              <div>
                <strong>Choose albums on your phone</strong>
                <span>
                  Scan this code if Google Photos did not open automatically, or whenever you
                  want to change the albums shown by Homebase.
                </span>
                <a href={status.settingsUri} rel="noreferrer" target="_blank">
                  Open on this device
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : null}

          {ready ? (
            <div className="picture-mode-controls">
              <label className="picture-mode-enabled">
                <span>
                  <strong>Automatic picture mode</strong>
                  <small>Start the slideshow when this device is idle.</small>
                </span>
                <input
                  checked={settings.enabled}
                  onChange={(event) => updateSettings({ ...settings, enabled: event.target.checked })}
                  role="switch"
                  type="checkbox"
                />
              </label>
              <div className="picture-mode-selects">
                <label>
                  <span>Start after</span>
                  <select
                    disabled={!settings.enabled}
                    value={settings.inactivityMinutes}
                    onChange={(event) => updateSettings({
                      ...settings,
                      inactivityMinutes: Number(event.target.value),
                    })}
                  >
                    <option value={1}>1 minute</option>
                    <option value={2}>2 minutes</option>
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>1 hour</option>
                  </select>
                </label>
                <label>
                  <span>Change picture every</span>
                  <select
                    value={settings.slideSeconds}
                    onChange={(event) => updateSettings({
                      ...settings,
                      slideSeconds: Number(event.target.value),
                    })}
                  >
                    <option value={10}>10 seconds</option>
                    <option value={15}>15 seconds</option>
                    <option value={20}>20 seconds</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>1 minute</option>
                  </select>
                </label>
                <label>
                  <span>Pictures from</span>
                  <select
                    value={settings.mediaSourceId}
                    onChange={(event) => updateSettings({
                      ...settings,
                      mediaSourceId: event.target.value,
                    })}
                  >
                    <option value="all">All selected albums</option>
                    {filterableSources.map((source) => (
                      <option key={source.id} value={source.id}>{source.displayName}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button className="secondary-button picture-mode-preview" onClick={requestPictureMode} type="button">
                <MonitorPlay size={18} aria-hidden="true" />
                Start picture mode now
              </button>
            </div>
          ) : null}

          <div className="photos-disconnect">
            {!confirmDisconnect ? (
              <button className="text-danger-button" onClick={() => setConfirmDisconnect(true)} type="button">
                <Unplug size={16} aria-hidden="true" />
                Disconnect Google Photos
              </button>
            ) : (
              <div role="alert">
                <span>This removes the Homebase photo-frame device, not your photos or albums.</span>
                <div>
                  <button className="danger-button" disabled={busy} onClick={() => void disconnect()} type="button">
                    {busy ? "Disconnecting…" : "Disconnect"}
                  </button>
                  <button className="secondary-button" onClick={() => setConfirmDisconnect(false)} type="button">
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : null}

      {message ? <p className="settings-message" role="status">{message}</p> : null}
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </section>
  );
}
