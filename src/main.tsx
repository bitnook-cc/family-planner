import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { AuthBoundary, AuthProvider } from "./features/auth/AuthProvider";
import { CalendarSetupBoundary } from "./features/calendar/CalendarSetupBoundary";
import { GoogleCalendarProvider } from "./features/calendar/GoogleCalendarProvider";
import { HouseholdProvider } from "./features/household/HouseholdProvider";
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
            <GoogleCalendarProvider>
              <CalendarSetupBoundary>
                <App />
              </CalendarSetupBoundary>
            </GoogleCalendarProvider>
          </HouseholdProvider>
        </AuthBoundary>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
