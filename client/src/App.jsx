import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Join from "./pages/Join.jsx";
import DeviceCheck from "./pages/DeviceCheck.jsx";
import Consent from "./pages/Consent.jsx";
import ExamRoom from "./pages/ExamRoom.jsx";
import Submitted from "./pages/Submitted.jsx";
import ExaminerLogin from "./pages/ExaminerLogin.jsx";
import ExaminerRegister from "./pages/ExaminerRegister.jsx";
import ExaminerDashboard from "./pages/ExaminerDashboard.jsx";
import ExamBuilder from "./pages/ExamBuilder.jsx";
import Grading from "./pages/Grading.jsx";
import Courses from "./pages/Courses.jsx";
import PlatformAdmin from "./pages/PlatformAdmin.jsx";
import Classroom from "./pages/Classroom.jsx";
import LectureLive from "./pages/LectureLive.jsx";
import LectureJoin from "./pages/LectureJoin.jsx";
import LectureWatch from "./pages/LectureWatch.jsx";
import StudentLogin from "./pages/StudentLogin.jsx";
import StudentPortal from "./pages/StudentPortal.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/join" element={<Join />} />
      <Route path="/j/:linkedCode" element={<Join />} />
      <Route path="/session/:sessionId/device-check" element={<DeviceCheck />} />
      <Route path="/session/:sessionId/consent" element={<Consent />} />
      <Route path="/session/:sessionId/exam" element={<ExamRoom />} />
      <Route path="/session/:sessionId/submitted" element={<Submitted />} />
      <Route path="/examiner/login" element={<ExaminerLogin />} />
      <Route path="/examiner/register" element={<ExaminerRegister />} />
      <Route path="/examiner" element={<ExaminerDashboard />} />
      <Route path="/examiner/builder" element={<ExamBuilder />} />
      <Route path="/examiner/grading" element={<Grading />} />
      <Route path="/examiner/courses" element={<Courses />} />
      <Route path="/examiner/classroom" element={<Classroom />} />
      <Route path="/examiner/classroom/live/:lectureId" element={<LectureLive />} />
      <Route path="/platform-admin" element={<PlatformAdmin />} />
      <Route path="/l/:linkedCode" element={<LectureJoin />} />
      <Route path="/lecture" element={<LectureJoin />} />
      <Route path="/lecture/:attendanceId/watch" element={<LectureWatch />} />
      <Route path="/student/login" element={<StudentLogin />} />
      <Route path="/student" element={<StudentPortal />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
