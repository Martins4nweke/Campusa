import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { getStudyToken } from "./lib/studyApi.js";

// The MedVR Study website (built when VITE_APP_MODE=study): its own small route set, none of Varsitor's pages.
const StudyAuth = lazy(() => import("./pages/StudyAuth.jsx"));
const StudyLanding = lazy(() => import("./pages/StudyLanding.jsx"));
const StudyHome = lazy(() => import("./pages/StudyHome.jsx"));
const StudyDashboard = lazy(() => import("./pages/StudyDashboard.jsx"));
const StudyLive = lazy(() => import("./pages/StudyLive.jsx"));
const Subscription = lazy(() => import("./pages/Subscription.jsx"));

export default function StudyApp() {
  return (
    <Suspense fallback={<div style={{ padding: 40 }}>Loading...</div>}>
      <Routes>
        <Route path="/" element={getStudyToken() ? <Navigate to="/study" replace /> : <StudyLanding />} />
        <Route path="/start" element={getStudyToken() ? <Navigate to="/study" replace /> : <StudyAuth />} />
        <Route path="/study" element={<StudyDashboard />} />
        <Route path="/study/lab" element={<StudyHome />} />
        <Route path="/live/:code" element={<StudyLive />} />
        <Route path="/subscription" element={<Subscription mode="study" />} />
        <Route path="/subscription/return" element={<Subscription mode="study" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
