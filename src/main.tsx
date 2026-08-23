import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { AuthBoundary, AuthProvider } from "./features/auth/AuthProvider";
import { CalendarSetupBoundary } from "./features/calendar/CalendarSetupBoundary";
import { CalendarReplicaProvider } from "./features/calendar/CalendarReplicaProvider";
import { GoogleCalendarProvider } from "./features/calendar/GoogleCalendarProvider";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { AlertSoundProvider } from "./features/reminders/AlertSoundProvider";
import { ReminderProvider } from "./features/reminders/ReminderProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
import { ShoppingProvider } from "./features/shopping/ShoppingProvider";
import { WeatherProvider } from "./features/weather/WeatherProvider";
import "./styles.css";

if (import.meta.env.PROD) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AuthBoundary>
          <HouseholdProvider>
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
          </HouseholdProvider>
        </AuthBoundary>
      </AuthProvider>
      <Analytics />
    </BrowserRouter>
  </StrictMode>,
);
