import { StrictMode } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { AuthBoundary, AuthProvider } from "./features/auth/AuthProvider";
import { useAuth } from "./features/auth/AuthContext";
import { CalendarSetupBoundary } from "./features/calendar/CalendarSetupBoundary";
import { CalendarReplicaProvider } from "./features/calendar/CalendarReplicaProvider";
import { GoogleCalendarProvider } from "./features/calendar/GoogleCalendarProvider";
import { takeGoogleReturn } from "./features/calendar/googleReturn";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { PwaInstallProvider } from "./features/install/PwaInstallProvider";
import { PushDispatchProvider } from "./features/notifications/PushDispatchProvider";
import { AlertSoundProvider } from "./features/reminders/AlertSoundProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
import { MealsProvider } from "./features/meals/MealsProvider";
import { ShoppingProvider } from "./features/shopping/ShoppingProvider";
import { WeatherProvider } from "./features/weather/WeatherProvider";
import { DebugOverlay } from "./components/DebugOverlay";
import { debugLog, useDebugChange } from "./lib/debug";
import "./styles/index.css";

registerSW({
  immediate: true,
  onRegisteredSW: (url) => debugLog("service-worker", `registered ${url}`),
  onOfflineReady: () => debugLog("service-worker", "offline ready"),
  onRegisterError: (error: unknown) => debugLog("service-worker", "registration failed", String(error)),
});

function AccountHousehold({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  useDebugChange("household tree key", user?.id ?? "demo");
  return <HouseholdProvider key={user?.id ?? "demo"}>{children}</HouseholdProvider>;
}

// Read (and strip) ?google=… from Google's consent screen before the router sees it.
const googleReturn = takeGoogleReturn();
if (googleReturn) debugLog("google return", googleReturn.status === "error" ? googleReturn.reason : "connected");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <PwaInstallProvider>
        <AuthProvider>
          <AuthBoundary>
            <AccountHousehold>
              <PushDispatchProvider>
                <ResponsibilitiesProvider>
                  <ShoppingProvider>
                    <MealsProvider>
                    <GoogleCalendarProvider>
                      <CalendarReplicaProvider>
                        <WeatherProvider>
                          <AlertSoundProvider>
                            <CalendarSetupBoundary>
                              <App />
                            </CalendarSetupBoundary>
                          </AlertSoundProvider>
                        </WeatherProvider>
                      </CalendarReplicaProvider>
                    </GoogleCalendarProvider>
                    </MealsProvider>
                  </ShoppingProvider>
                </ResponsibilitiesProvider>
              </PushDispatchProvider>
            </AccountHousehold>
          </AuthBoundary>
        </AuthProvider>
        <Analytics />
        <DebugOverlay />
      </PwaInstallProvider>
    </BrowserRouter>
  </StrictMode>,
);
