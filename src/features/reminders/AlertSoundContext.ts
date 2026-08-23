import { createContext, useContext } from "react";

export interface AlertSoundContextValue {
  soundEnabled: boolean;
  audioReady: boolean;
  setSoundEnabled: (enabled: boolean) => Promise<void>;
  unlockAudio: () => Promise<boolean>;
}

export const AlertSoundContext = createContext<AlertSoundContextValue>({
  soundEnabled: true,
  audioReady: false,
  setSoundEnabled: async () => undefined,
  unlockAudio: async () => false,
});

export function useAlertSound() {
  return useContext(AlertSoundContext);
}
