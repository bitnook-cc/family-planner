import { useState } from "react";
import { CheckCircle2, Download, Share2 } from "lucide-react";
import { usePwaInstall } from "../install/PwaInstallContext";
import { SettingsCard } from "./SettingsCard";

export function PwaInstallSettings() {
  const { canPrompt, installed, manualPlatform, requestInstall } = usePwaInstall();
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const install = async () => {
    setInstalling(true);
    setMessage(null);
    try {
      const outcome = await requestInstall();
      if (outcome === "accepted") {
        setMessage("Installation accepted. Homebase will appear with your other apps.");
      } else if (outcome === "dismissed") {
        setMessage("Installation cancelled. You can try again from your browser’s install menu.");
      } else {
        setMessage("The browser install prompt is not available right now.");
      }
    } catch {
      setMessage("Homebase could not open the browser’s install prompt.");
    } finally {
      setInstalling(false);
    }
  };

  return (
    <SettingsCard
      className="install-settings"
      description="Full-screen app window and the most reliable notifications."
      icon={<Download size={20} />}
      title="Install Homebase" tone="accent"
      titleId="install-settings-title"
    >
      {installed ? (
        <div className="install-state" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span><strong>Homebase is installed</strong><small>You’re using the app on this device.</small></span>
        </div>
      ) : canPrompt ? (
        <div className="settings-actions">
          <button className="btn" disabled={installing} onClick={() => void install()} type="button">
            <Download size={18} aria-hidden="true" />
            {installing ? "Opening installer…" : "Install Homebase"}
          </button>
        </div>
      ) : manualPlatform === "ios" ? (
        <ol className="install-steps">
          <li>Tap <Share2 size={16} aria-label="Share" /> in the browser.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong>.</li>
        </ol>
      ) : (
        <p className="settings-description">
          Open the browser menu and choose <strong>Install Homebase</strong> or <strong>Add to Home Screen</strong>.
        </p>
      )}

      {message ? <p className="settings-message" role="status">{message}</p> : null}
    </SettingsCard>
  );
}
