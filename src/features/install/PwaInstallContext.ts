import { createContext, useContext } from "react";

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";
export type ManualInstallPlatform = "ios" | "browser";

export interface PwaInstallContextValue {
  installed: boolean;
  canPrompt: boolean;
  manualPlatform: ManualInstallPlatform;
  requestInstall: () => Promise<InstallOutcome>;
}

export const PwaInstallContext = createContext<PwaInstallContextValue>({
  installed: false,
  canPrompt: false,
  manualPlatform: "browser",
  requestInstall: async () => "unavailable",
});

export function usePwaInstall() {
  return useContext(PwaInstallContext);
}
