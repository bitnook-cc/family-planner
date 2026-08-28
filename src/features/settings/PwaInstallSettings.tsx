import { useState } from "react";
import { CheckCircle2, Download, Share2 } from "lucide-react";
import { usePwaInstall } from "../install/PwaInstallContext";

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
    <section className="panel settings-section install-settings">
      <div className="settings-section-heading">
        <span><Download size={21} aria-hidden="true" /></span>
        <div>
          <p className="section-eyebrow">This device</p>
          <h3>Install Homebase</h3>
        </div>
      </div>
      <p>
        Add Homebase to this device for a full-screen app window, a launcher icon, and the most
        reliable background notification support.
      </p>

      {installed ? (
        <div className="install-state installed" role="status">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span><strong>Homebase is installed</strong><small>You’re using the standalone app on this device.</small></span>
        </div>
      ) : canPrompt ? (
        <div className="install-actions">
          <button disabled={installing} onClick={() => void install()} type="button">
            <Download size={18} aria-hidden="true" />
            {installing ? "Opening installer…" : "Install Homebase"}
          </button>
          <span>Your browser will ask you to confirm.</span>
        </div>
      ) : manualPlatform === "ios" ? (
        <div className="install-manual">
          <strong><Share2 size={18} aria-hidden="true" /> Add from the Share menu</strong>
          <ol>
            <li>Open the browser’s Share menu.</li>
            <li>Choose <strong>Add to Home Screen</strong>.</li>
            <li>Confirm <strong>Add</strong>, keeping “Open as Web App” enabled if it appears.</li>
          </ol>
        </div>
      ) : (
        <div className="install-manual">
          <strong>Use the browser install menu</strong>
          <p>
            Open the browser menu and choose <strong>Install Homebase</strong> or
            <strong> Add to Home Screen</strong>. The option appears once the browser considers
            this site installable.
          </p>
        </div>
      )}

      {message ? <p className="settings-message" role="status">{message}</p> : null}
    </section>
  );
}
