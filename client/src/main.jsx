import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./lib/friendlyNetworkError.js"; // plain-language "no connection" message
import "./index.css";
import App from "./App.jsx";
import UpdateWatcher from "./components/UpdateWatcher.jsx";
import PushPrompt from "./components/PushPrompt.jsx";
import PushChime from "./components/PushChime.jsx";
import "./components/UpdateWatcher.css";
import InstallPrompt from "./components/InstallPrompt.jsx";
import "./components/InstallPrompt.css";
import KeyboardGuard from "./components/KeyboardGuard.jsx";
import "./mobile.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <UpdateWatcher />
      <PushPrompt />
      <PushChime />
      <InstallPrompt />
      <KeyboardGuard />
    </BrowserRouter>
  </StrictMode>
);
