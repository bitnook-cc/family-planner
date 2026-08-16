import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { AuthBoundary, AuthProvider } from "./features/auth/AuthProvider";
import { CalendarSetupBoundary } from "./features/calendar/CalendarSetupBoundary";
import { CalendarReplicaProvider } from "./features/calendar/CalendarReplicaProvider";
import { GoogleCalendarProvider } from "./features/calendar/GoogleCalendarProvider";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
import { ResponsibilitiesProvider } from "./features/responsibilities/ResponsibilitiesProvider";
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
              <GoogleCalendarProvider>
                <CalendarReplicaProvider>
                  <CalendarSetupBoundary>
                    <App />
                  </CalendarSetupBoundary>
                </CalendarReplicaProvider>
              </GoogleCalendarProvider>
            </ResponsibilitiesProvider>
          </HouseholdProvider>
        </AuthBoundary>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
