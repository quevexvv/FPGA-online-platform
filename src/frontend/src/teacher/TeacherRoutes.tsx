import { Routes, Route, Navigate } from 'react-router';
import { TeacherLabs, TeacherBoard, TeacherGroups } from './TeacherHome';

export default function TeacherRoutes() {
  return (
    <Routes>
      <Route path="/teacher/labs" element={<TeacherLabs />} />
      <Route path="/teacher/groups" element={<TeacherGroups />} />
      <Route path="/teacher/board" element={<TeacherBoard />} />
      <Route path="*" element={<Navigate to="/teacher/groups" replace />} />
    </Routes>
  );
}
