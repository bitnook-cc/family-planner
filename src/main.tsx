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
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { PwaInstallProvider } from "./features/install/PwaInstallProvider";
import { PushDispatchProvider } from "./features/notifications/PushDispatchProvider";
import { AlertSoundProvider } from "./features/reminders/AlertSoundProvider";
import { ReminderProvider } from "./features/reminders/ReminderProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
import { ShoppingProvider } from "./features/shopping/ShoppingProvider";
import { WeatherProvider } from "./features/weather/WeatherProvider";
import "./styles/index.css";

registerSW({ immediate: true });

function AccountHousehold({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <HouseholdProvider key={user?.id ?? "demo"}>{children}</HouseholdProvider>;
}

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
                    <GoogleCalendarProvider>
                      <CalendarReplicaProvider>
                        <WeatherProvider>
                          <ReminderProvider>
                            <AlertSoundProvider>
                              <CalendarSetupBoundary>
                                <App />
                              </CalendarSetupBoundary>
                            </AlertSoundProvider>
                          </ReminderProvider>
                        </WeatherProvider>
                      </CalendarReplicaProvider>
                    </GoogleCalendarProvider>
                  </ShoppingProvider>
                </ResponsibilitiesProvider>
              </PushDispatchProvider>
            </AccountHousehold>
          </AuthBoundary>
        </AuthProvider>
        <Analytics />
      </PwaInstallProvider>
    </BrowserRouter>
  </StrictMode>,
);
