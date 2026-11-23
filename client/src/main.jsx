import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./lib/friendlyNetworkError.js"; // plain-language "no connection" message
import "./index.css";
import "./themes.css"; // look and feel A/B/C (2026-11-23)
import { initTheme } from "./lib/theme.js";
import App from "./App.jsx";
import UpdateWatcher from "./components/UpdateWatcher.jsx";
import ReturnToPage from "./components/ReturnToPage.jsx"; // back to the last page after the phone closes the app (2026-11-17)
import PushPrompt from "./components/PushPrompt.jsx";
import PushChime from "./components/PushChime.jsx";
import "./components/UpdateWatcher.css";
import InstallPrompt from "./components/InstallPrompt.jsx";
import "./components/InstallPrompt.css";
import KeyboardGuard from "./components/KeyboardGuard.jsx";
import "./mobile.css";

// Ossevia Study is the same code built with VITE_APP_MODE=study: only its own small page set, none of Varsitor's
// push, install or update prompts.
const STUDY = import.meta.env.VITE_APP_MODE === "study";
if (!STUDY) initTheme(); // Varsitor's look (A, B or C) before the first page draws
// Meetings v2 stage A2: incoming calls (Accept / Decline) and missed-call notes on every page.
const MeetingRingWatcher = STUDY ? () => null : lazy(() => import("./components/MeetingRingWatcher.jsx"));
const StudyApp = STUDY ? lazy(() => import("./StudyApp.jsx")) : null;
const StudyServiceWorker = STUDY ? lazy(() => import("./components/StudyServiceWorker.jsx")) : () => null; // stage 84: Study works offline too

createRoot(document.getElementById("root")).render(
  STUDY ? (
    <StrictMode>
      <BrowserRouter>
        <Suspense fallback={null}>
          <StudyApp />
        </Suspense>
        <Suspense fallback={null}><StudyServiceWorker /></Suspense>
      </BrowserRouter>
    </StrictMode>
  ) : (
  <StrictMode>
    <BrowserRouter>
      <App />
      <ReturnToPage />
      <UpdateWatcher />
      <PushPrompt />
      <PushChime />
      <Suspense fallback={null}><MeetingRingWatcher /></Suspense>
      <InstallPrompt />
      <KeyboardGuard />
    </BrowserRouter>
  </StrictMode>
  )
);
