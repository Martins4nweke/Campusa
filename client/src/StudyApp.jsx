import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { getStudyToken } from "./lib/studyApi.js";

// The Ossevia Study website (built when VITE_APP_MODE=study): its own small route set, none of Varsitor's pages.
const StudyAuth = lazy(() => import("./pages/StudyAuth.jsx"));
const StudyLanding = lazy(() => import("./pages/StudyLanding.jsx"));
const StudyHome = lazy(() => import("./pages/StudyHome.jsx"));
const StudyDashboard = lazy(() => import("./pages/StudyDashboard.jsx"));
const StudyLive = lazy(() => import("./pages/StudyLive.jsx"));
const Subscription = lazy(() => import("./pages/StudySubscription.jsx"));
const Credits = lazy(() => import("./pages/Credits.jsx")); // stage D0
const StudyOffline = lazy(() => import("./pages/StudyOffline.jsx")); // stage 84
const StudyResearch = lazy(() => import("./pages/StudyResearch.jsx")); // stage 93
const StudyForms = lazy(() => import("./pages/StudyForms.jsx")); // stage 94
const StudyTeam = lazy(() => import("./pages/StudyTeam.jsx")); // stage 96
const StudyStudent = lazy(() => import("./pages/StudyStudent.jsx")); // stage 94
const Terms = lazy(() => import("./pages/Terms.jsx")); // 2026-11-17: Ossevia terms (Nigeria and South Africa)

export default function StudyApp() {
  useLocation(); // re-check the sign-in on every page change (fixes the blank page after Sign out)
  return (
    <Suspense fallback={<div style={{ padding: 40 }}>Loading...</div>}>
      <Routes>
        <Route path="/" element={getStudyToken() ? <Navigate to="/study" replace /> : <StudyLanding />} />
        <Route path="/start" element={getStudyToken() ? <Navigate to="/study" replace /> : <StudyAuth />} />
        <Route path="/study" element={<StudyDashboard />} />
        <Route path="/study/lab" element={<StudyHome />} />
        <Route path="/study/offline" element={<StudyOffline />} />
        <Route path="/research" element={<StudyResearch />} />
        <Route path="/research/team" element={<StudyTeam />} />
        <Route path="/research/forms" element={<StudyForms />} />
        <Route path="/research/student/:code" element={<StudyStudent />} />
        <Route path="/live/:code" element={<StudyLive />} />
        <Route path="/subscription" element={<Subscription />} />
        <Route path="/subscription/return" element={<Subscription />} />
        <Route path="/credits" element={<Credits />} />
        <Route path="/terms" element={<Terms product="ossevia" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
