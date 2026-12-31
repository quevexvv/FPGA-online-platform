import { lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router';
import { TeacherGroups } from './GroupDirectory';
import { TeacherLabs, TeacherBoard } from './TeacherHome';

const OwnHistory = lazy(() =>
  import('@/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const OwnReport = lazy(() => import('@/pages/ReportPage').then((m) => ({ default: m.ReportPage })));
const StudentPage = lazy(() => import('./StudentPage'));
const StudentReportPage = lazy(() => import('./StudentReportPage'));
const GroupPage = lazy(() => import('./GroupPage'));
const TrialPage = lazy(() => import('./TrialPage'));
const LabEditor = lazy(() => import('./LabEditor'));
export default function TeacherRoutes() {
  return (
    <Routes>
      <Route path="/teacher/labs" element={<TeacherLabs />} />
      <Route path="/teacher/labs/new" element={<LabEditor />} />
      <Route path="/teacher/labs/:labId/trial" element={<TrialPage />} />
      <Route path="/teacher/labs/:labId" element={<LabEditor />} />
      <Route path="/teacher/groups" element={<TeacherGroups />} />
      <Route path="/teacher/groups/:groupId" element={<GroupPage />} />
      <Route path="/teacher/groups/:groupId/students/:studentId" element={<StudentPage />} />
      <Route
        path="/teacher/groups/:groupId/submissions/:submissionId"
        element={<StudentReportPage />}
      />
      <Route path="/teacher/history" element={<OwnHistory teacher />} />
      <Route path="/teacher/history/:submissionId" element={<OwnReport teacher />} />
      <Route path="/teacher/board" element={<TeacherBoard />} />
      <Route path="*" element={<Navigate to="/teacher/groups" replace />} />
    </Routes>
  );
}
