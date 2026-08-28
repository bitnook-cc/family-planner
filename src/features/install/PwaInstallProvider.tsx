import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { PwaInstallContext } from "./PwaInstallContext";
import type { InstallOutcome, PwaInstallContextValue } from "./PwaInstallContext";

interface InstallChoice {
  outcome: "accepted" | "dismissed";
  platform?: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<InstallChoice | void>;
  userChoice?: Promise<InstallChoice>;
}

function isStandalone() {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.("(display-mode: standalone)").matches === true ||
    navigatorWithStandalone.standalone === true;
}

function manualPlatform() {
  const navigatorWithTouch = navigator as Navigator & { maxTouchPoints?: number };
  const iosUserAgent = /iPad|iPhone|iPod/i.test(navigator.userAgent);
  const desktopModeIpad = navigator.platform === "MacIntel" &&
    (navigatorWithTouch.maxTouchPoints ?? 0) > 1;
  return iosUserAgent || desktopModeIpad ? "ios" : "browser";
}

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(isStandalone);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const displayMode = window.matchMedia?.("(display-mode: standalone)");
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const handleDisplayMode = (event: MediaQueryListEvent) => {
      if (event.matches) handleInstalled();
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    displayMode?.addEventListener?.("change", handleDisplayMode);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      displayMode?.removeEventListener?.("change", handleDisplayMode);
    };
  }, []);

  const requestInstall = useCallback(async (): Promise<InstallOutcome> => {
    if (!installPrompt) return "unavailable";
    const promptResult = await installPrompt.prompt();
    const choice = promptResult ?? await installPrompt.userChoice;
    setInstallPrompt(null);
    return choice?.outcome ?? "dismissed";
  }, [installPrompt]);

  const value = useMemo<PwaInstallContextValue>(() => ({
    installed,
    canPrompt: !installed && Boolean(installPrompt),
    manualPlatform: manualPlatform(),
    requestInstall,
  }), [installPrompt, installed, requestInstall]);

  return <PwaInstallContext.Provider value={value}>{children}</PwaInstallContext.Provider>;
}
