import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { onCollegeAddress } from "./components/LoginLogo.jsx";
import FrontDoor from "./pages/FrontDoor.jsx"; // plain sign-in front page (2026-11-17); the old marketing page (pages/Home.jsx) is kept but not shown
import Terms from "./pages/Terms.jsx";

// Each page's code is downloaded only when that page is opened (2026-09-29
// speed pass) — an applicant opening the admission portal no longer
// downloads the examiner, HOD, Accounts and proctoring screens too.
const Home = lazy(() => import("./pages/Home.jsx")); // /about: features and tools, linked from the front page (2026-11-27)
const Join = lazy(() => import("./pages/Join.jsx"));
const DeviceCheck = lazy(() => import("./pages/DeviceCheck.jsx"));
const Consent = lazy(() => import("./pages/Consent.jsx"));
const Credits = lazy(() => import("./pages/Credits.jsx")); // stage D0: credits and licences of the 3D lab
const JesseValidation = lazy(() => import("./pages/JesseValidation.jsx")); // public: Jesse's statistical validation against metafor (2026-11-24)
const ExamRoom = lazy(() => import("./pages/ExamRoom.jsx"));
const Submitted = lazy(() => import("./pages/Submitted.jsx"));
const StaffLogin = lazy(() => import("./pages/StaffLogin.jsx"));
const StaffRegister = lazy(() => import("./pages/StaffRegister.jsx"));
const StaffForgotPassword = lazy(() => import("./pages/StaffForgotPassword.jsx"));
const StaffResetPassword = lazy(() => import("./pages/StaffResetPassword.jsx"));
const StaffDashboard = lazy(() => import("./pages/StaffDashboard.jsx"));
const ExamBuilder = lazy(() => import("./pages/ExamBuilder.jsx"));
const Grading = lazy(() => import("./pages/Grading.jsx"));
const Courses = lazy(() => import("./pages/Courses.jsx"));
const Hod = lazy(() => import("./pages/Hod.jsx"));
const StaffMessages = lazy(() => import("./pages/StaffMessages.jsx"));
const DepartmentDocuments = lazy(() => import("./pages/DepartmentDocuments.jsx"));
const Dean = lazy(() => import("./pages/Dean.jsx"));
const ExamsRecords = lazy(() => import("./pages/ExamsRecords.jsx"));
const Registrar = lazy(() => import("./pages/Registrar.jsx"));
const Accounts = lazy(() => import("./pages/Accounts.jsx"));
const AcceptOffer = lazy(() => import("./pages/AcceptOffer.jsx"));
const InstitutionAdmin = lazy(() => import("./pages/InstitutionAdmin.jsx"));
const PlatformAdmin = lazy(() => import("./pages/PlatformAdmin.jsx"));
const Classroom = lazy(() => import("./pages/Classroom.jsx"));
const Help = lazy(() => import("./pages/Help.jsx"));
const LectureJoin = lazy(() => import("./pages/LectureJoin.jsx"));
const LectureWatchGate = lazy(() => import("./pages/LectureWatchGate.jsx"));
const LectureMeet = lazy(() => import("./pages/LectureMeet.jsx"));
const Meetings = lazy(() => import("./pages/Meetings.jsx"));
const DepartmentBrand = lazy(() => import("./pages/DepartmentBrand.jsx"));
const PrepareLecture = lazy(() => import("./pages/PrepareLecture.jsx"));
const CampusaOffline = lazy(() => import("./pages/CampusaOffline.jsx")); // Ossevia without internet, inside Campusa
const StudentLab = lazy(() => import("./pages/StudentLab.jsx"));
const StudentMeetings = lazy(() => import("./pages/StudentMeetings.jsx")); // meetings v2 stage A1
const StudentCheckin = lazy(() => import("./pages/StudentCheckin.jsx")); // lectures held in class (2026-11-16)
const StudentRecording = lazy(() => import("./pages/StudentRecording.jsx")); // recording page (2026-11-17)
const MeetingRoom = lazy(() => import("./pages/MeetingRoom.jsx"));
const AppStart = lazy(() => import("./pages/AppStart.jsx"));
const StudentLogin = lazy(() => import("./pages/StudentLogin.jsx"));
const StudentForgotPassword = lazy(() => import("./pages/StudentForgotPassword.jsx"));
const StudentResetPassword = lazy(() => import("./pages/StudentResetPassword.jsx"));
const StudentPortal = lazy(() => import("./pages/StudentPortal.jsx"));
const SecuritySettings = lazy(() => import("./pages/SecuritySettings.jsx"));
const StudentSecurity = lazy(() => import("./pages/StudentSecurity.jsx"));
const Subscription = lazy(() => import("./pages/Subscription.jsx"));
const Tools = lazy(() => import("./pages/Tools.jsx")); // Tools (2026-11-23)
const ThesisCheck = lazy(() => import("./pages/ThesisCheck.jsx")); // thesis format checker (2026-11-23)
const ThesisRules = lazy(() => import("./pages/ThesisRules.jsx"));
const VerifyCertificate = lazy(() => import("./pages/VerifyCertificate.jsx")); // public certificate check (2026-11-23)
const StaffOverview = lazy(() => import("./pages/StaffOverview.jsx")); // home screens (2026-11-23)
const StudentHome = lazy(() => import("./pages/StudentHome.jsx"));
const ManuscriptCheck = lazy(() => import("./pages/ManuscriptCheck.jsx")); // manuscript checker (2026-11-23)
const StudyPlanner = lazy(() => import("./pages/StudyPlanner.jsx")); // study planner (2026-11-23)
const Msiri = lazy(() => import("./pages/Msiri.jsx")); // Msiri trial randomisation (2026-11-23)
const Timetable = lazy(() => import("./pages/Timetable.jsx")); // course outlines and timetables (2026-11-25)
const StudentTimetable = lazy(() => import("./pages/StudentTimetable.jsx"));
const Sam = lazy(() => import("./pages/Sam.jsx")); // Sam reference checker (2026-11-24)
const Review = lazy(() => import("./pages/Review.jsx")); // Review workspace, systematic review screening (2026-11-24)
const StudentMessages = lazy(() => import("./pages/StudentMessages.jsx"));
const StaffStudentMessages = lazy(() => import("./pages/StaffStudentMessages.jsx"));
const StaffAnnouncements = lazy(() => import("./pages/StaffAnnouncements.jsx"));
const ApplyPortal = lazy(() => import("./pages/ApplyPortal.jsx"));
const CollegeHome = lazy(() => import("./pages/CollegeHome.jsx"));
const Directory = lazy(() => import("./pages/Directory.jsx")); // college search, shown at the platform address (2026-12-18)
// True on campusa.co.za itself (or www), not on a college address. VITE_TENANT_ROOTS lists the platform addresses.
function onDirectoryHost() {
  try {
    const roots = String(import.meta.env.VITE_TENANT_ROOTS || "campusa.co.za").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    const h = window.location.hostname.toLowerCase();
    return roots.some((r) => h === r || h === "www." + r);
  } catch { return false; }
}
const ApplyVerifyEmail = lazy(() => import("./pages/ApplyLinks.jsx").then((m) => ({ default: m.ApplyVerifyEmail })));
const ApplyResetPassword = lazy(() => import("./pages/ApplyLinks.jsx").then((m) => ({ default: m.ApplyResetPassword })));

// The old peer-to-peer "basic room" sent a separate video stream to every
// student and so used far more data; old links now open the LiveKit room.
function ToStaffLive() {
  const { lectureId } = useParams();
  return <Navigate to={`/staff/classroom/live/${lectureId}`} replace />;
}
function ToStudentMeet() {
  const { attendanceId } = useParams();
  return <Navigate to={`/lecture/${attendanceId}/meet`} replace />;
}

// Home page: on a college's own address (or a ?college= preview link) it is that college's front page; anywhere
// else it is the sign-in door.
function RootPage() {
  const preview = new URLSearchParams(window.location.search).get("college");
  if (onCollegeAddress() || preview) return <CollegeHome fallback={<FrontDoor />} />;
  if (onDirectoryHost()) return <Directory />;
  return <FrontDoor />;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
    <Routes>
      <Route path="/" element={<RootPage />} />
      <Route path="/colleges" element={<Directory />} />
      <Route path="/signin" element={<FrontDoor />} />
      <Route path="/about" element={<Home />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/app" element={<AppStart />} />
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
      <Route path="/staff/security" element={<SecuritySettings />} />
      <Route path="/staff/messages" element={<StaffMessages />} />
      <Route path="/staff/student-messages" element={<StaffStudentMessages />} />
      <Route path="/staff/announcements" element={<StaffAnnouncements />} />
      <Route path="/staff/department-documents" element={<DepartmentDocuments />} />
      <Route path="/staff/dean" element={<Dean />} />
      <Route path="/staff/exams-records" element={<ExamsRecords />} />
      <Route path="/staff/registrar" element={<Registrar />} />
      <Route path="/staff/accounts" element={<Accounts />} />
      <Route path="/staff/institution-admin" element={<InstitutionAdmin />} />
      <Route path="/admission/accept/:token" element={<AcceptOffer />} />
      <Route path="/staff/classroom" element={<Classroom />} />
      <Route path="/staff/meetings" element={<Meetings />} />
      <Route path="/staff/department-brand" element={<DepartmentBrand />} />
      <Route path="/staff/prepare" element={<PrepareLecture />} />
      <Route path="/staff/offline" element={<CampusaOffline mode="staff" />} />
      <Route path="/student/offline" element={<CampusaOffline mode="student" />} />
      <Route path="/meet/:code" element={<MeetingRoom />} />
      <Route path="/staff/help" element={<Help mode="staff" />} />
      <Route path="/student/help" element={<Help mode="student" />} />
      <Route path="/help" element={<Help mode="public" />} />
      <Route path="/staff/classroom/live/:lectureId" element={<LectureMeet mode="staff" />} />
      <Route path="/staff/classroom/classic/:lectureId" element={<ToStaffLive />} />
      <Route path="/platform-admin" element={<PlatformAdmin />} />
      <Route path="/l/:linkedCode" element={<LectureJoin />} />
      <Route path="/lecture" element={<LectureJoin />} />
      <Route path="/lecture/:attendanceId/watch" element={<LectureWatchGate />} />
      <Route path="/lecture/:attendanceId/classic" element={<ToStudentMeet />} />
      <Route path="/lecture/:attendanceId/meet" element={<LectureMeet mode="student" />} />
      <Route path="/staff/classroom/meet/:lectureId" element={<LectureMeet mode="staff" />} />
      <Route path="/student/login" element={<StudentLogin />} />
      <Route path="/student/forgot-password" element={<StudentForgotPassword />} />
      <Route path="/student/reset-password/:token" element={<StudentResetPassword />} />
      <Route path="/student/security" element={<StudentSecurity />} />
      <Route path="/staff/subscription" element={<Subscription mode="staff" />} />
      <Route path="/student/subscription" element={<Subscription mode="student" />} />
      <Route path="/staff/tools" element={<Tools mode="staff" />} />
      <Route path="/student/tools" element={<Tools mode="student" />} />
      <Route path="/staff/thesis-check" element={<ThesisCheck mode="staff" />} />
      <Route path="/student/thesis-check" element={<ThesisCheck mode="student" />} />
      <Route path="/staff/thesis-rules" element={<ThesisRules />} />
      <Route path="/staff/overview" element={<StaffOverview />} />
      <Route path="/student/home" element={<StudentHome />} />
      <Route path="/staff/manuscript-check" element={<ManuscriptCheck mode="staff" />} />
      <Route path="/student/manuscript-check" element={<ManuscriptCheck mode="student" />} />
      <Route path="/staff/study-planner" element={<StudyPlanner mode="staff" />} />
      <Route path="/student/study-planner" element={<StudyPlanner mode="student" />} />
      <Route path="/staff/msiri" element={<Msiri mode="staff" />} />
      <Route path="/student/msiri" element={<Msiri mode="student" />} />
      <Route path="/staff/timetable" element={<Timetable />} />
      <Route path="/student/timetable" element={<StudentTimetable />} />
      <Route path="/staff/sam" element={<Sam mode="staff" />} />
      <Route path="/student/sam" element={<Sam mode="student" />} />
      <Route path="/staff/review" element={<Review mode="staff" />} />
      <Route path="/student/review" element={<Review mode="student" />} />
      <Route path="/verify" element={<VerifyCertificate />} />
      <Route path="/verify/:code" element={<VerifyCertificate />} />
      <Route path="/student/lab" element={<StudentLab />} />
      <Route path="/student/meetings" element={<StudentMeetings />} />
      <Route path="/student/checkin" element={<StudentCheckin />} />
      <Route path="/student/recording/:lectureId" element={<StudentRecording />} />
      <Route path="/subscription/return" element={<Subscription mode="auto" />} />
      <Route path="/student/messages" element={<StudentMessages />} />
      <Route path="/student" element={<StudentPortal />} />
      {/* Admission portal for intending students (2026-09-29) — public, no matric number. */}
      <Route path="/apply/verify/:token" element={<ApplyVerifyEmail />} />
      <Route path="/apply/reset/:token" element={<ApplyResetPassword />} />
      <Route path="/apply/:short" element={<ApplyPortal />} />
      <Route path="/credits" element={<Credits />} />
      <Route path="/jesse/validation" element={<JesseValidation />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

function PageLoading() {
  return (
    <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink-soft, #666)", fontSize: 15 }}>
      Loading…
    </div>
  );
}
