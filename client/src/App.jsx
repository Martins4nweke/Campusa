import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home.jsx";
import Join from "./pages/Join.jsx";
import DeviceCheck from "./pages/DeviceCheck.jsx";
import Consent from "./pages/Consent.jsx";
import ExamRoom from "./pages/ExamRoom.jsx";
import Submitted from "./pages/Submitted.jsx";
import StaffLogin from "./pages/StaffLogin.jsx";
import StaffRegister from "./pages/StaffRegister.jsx";
import StaffForgotPassword from "./pages/StaffForgotPassword.jsx";
import StaffResetPassword from "./pages/StaffResetPassword.jsx";
import StaffDashboard from "./pages/StaffDashboard.jsx";
import ExamBuilder from "./pages/ExamBuilder.jsx";
import Grading from "./pages/Grading.jsx";
import Courses from "./pages/Courses.jsx";
import Hod from "./pages/Hod.jsx";
import StaffMessages from "./pages/StaffMessages.jsx";
import Dean from "./pages/Dean.jsx";
import ExamsRecords from "./pages/ExamsRecords.jsx";
import Registrar from "./pages/Registrar.jsx";
import Accounts from "./pages/Accounts.jsx";
import AcceptOffer from "./pages/AcceptOffer.jsx";
import InstitutionAdmin from "./pages/InstitutionAdmin.jsx";
import PlatformAdmin from "./pages/PlatformAdmin.jsx";
import Classroom from "./pages/Classroom.jsx";
import LectureLive from "./pages/LectureLive.jsx";
import LectureJoin from "./pages/LectureJoin.jsx";
import LectureWatch from "./pages/LectureWatch.jsx";
import StudentLogin from "./pages/StudentLogin.jsx";
import StudentForgotPassword from "./pages/StudentForgotPassword.jsx";
import StudentResetPassword from "./pages/StudentResetPassword.jsx";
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
      <Route path="/staff/login" element={<StaffLogin />} />
      <Route path="/staff/register" element={<StaffRegister />} />
      <Route path="/staff/forgot-password" element={<StaffForgotPassword />} />
      <Route path="/staff/reset-password/:token" element={<StaffResetPassword />} />
      <Route path="/staff" element={<StaffDashboard />} />
      <Route path="/staff/builder" element={<ExamBuilder />} />
      <Route path="/staff/grading" element={<Grading />} />
      <Route path="/staff/courses" element={<Courses />} />
      <Route path="/staff/hod" element={<Hod />} />
      <Route path="/staff/messages" element={<StaffMessages />} />
      <Route path="/staff/dean" element={<Dean />} />
      <Route path="/staff/exams-records" element={<ExamsRecords />} />
      <Route path="/staff/registrar" element={<Registrar />} />
      <Route path="/staff/accounts" element={<Accounts />} />
      <Route path="/staff/institution-admin" element={<InstitutionAdmin />} />
      <Route path="/admission/accept/:token" element={<AcceptOffer />} />
      <Route path="/staff/classroom" element={<Classroom />} />
      <Route path="/staff/classroom/live/:lectureId" element={<LectureLive />} />
      <Route path="/platform-admin" element={<PlatformAdmin />} />
      <Route path="/l/:linkedCode" element={<LectureJoin />} />
      <Route path="/lecture" element={<LectureJoin />} />
      <Route path="/lecture/:attendanceId/watch" element={<LectureWatch />} />
      <Route path="/student/login" element={<StudentLogin />} />
      <Route path="/student/forgot-password" element={<StudentForgotPassword />} />
      <Route path="/student/reset-password/:token" element={<StudentResetPassword />} />
      <Route path="/student" element={<StudentPortal />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
