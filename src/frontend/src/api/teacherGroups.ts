import type { HistoryPageData, LabStatus, RunLogs, RunStatus, SubmissionLanguage } from '@/types';
import { apiRequest } from './client';
import { requireHistoryPage, requireLogs, requireRun } from './submissions';
import {
  invalid,
  isCount,
  isId,
  nullableTimestamp,
  pageParams,
  requireList,
  type PageOptions,
} from './teacherCommon';

export interface TeacherGroup {
  id: string;
  name: string;
  teacher_id: string;
}
export interface GroupStudent {
  id: string;
  full_name: string;
  avatar_url: string | null;
}
export interface GroupAssignment {
  lab_id: string;
  title: string;
  deadline: string | null;
}
interface Progress {
  attempts: number;
  last_submitted_at: string | null;
  status: LabStatus;
}
export interface AssignmentResult extends Progress {
  student_id: string;
  full_name: string;
}
export interface StudentProgress extends Progress {
  lab_id: string;
  title: string;
}
export interface StudentReport {
  id: string;
  source_code: string;
  language: SubmissionLanguage;
  run: RunStatus;
}

// Все отчёты преподавателя запрашиваются в контексте подтверждённой группы.
const groupPath = (groupId: string) => '/teacher/groups/' + encodeURIComponent(groupId);
const studentPath = (groupId: string, studentId: string) =>
  groupPath(groupId) + '/students/' + encodeURIComponent(studentId);
const assignmentPath = (groupId: string, labId: string) =>
  groupPath(groupId) + '/assignments/' + encodeURIComponent(labId);
const reportPath = (groupId: string, submissionId: string) =>
  groupPath(groupId) + '/submissions/' + encodeURIComponent(submissionId);

function progress<T extends Progress>(row: T): T {
  if (!isCount(row?.attempts) || !['not_started', 'in_progress', 'passed'].includes(row.status))
    invalid();
  return { ...row, last_submitted_at: nullableTimestamp(row.last_submitted_at) };
}

export async function listTeacherGroups(options?: PageOptions): Promise<TeacherGroup[]> {
  const groups = requireList(
    await apiRequest<TeacherGroup[]>('/teacher/groups?' + pageParams(options)),
  );
  if (!groups.every((row) => isId(row?.id) && typeof row.name === 'string' && isId(row.teacher_id)))
    invalid();
  return groups;
}

export async function listGroupStudents(
  groupId: string,
  options?: PageOptions,
): Promise<GroupStudent[]> {
  const rows = requireList(
    await apiRequest<GroupStudent[]>(groupPath(groupId) + '/students?' + pageParams(options)),
  );
  if (
    !rows.every(
      (row) =>
        isId(row?.id) &&
        typeof row.full_name === 'string' &&
        (row.avatar_url === null || typeof row.avatar_url === 'string'),
    )
  )
    invalid();
  return rows;
}

export async function listGroupAssignments(groupId: string): Promise<GroupAssignment[]> {
  const data = await apiRequest<GroupAssignment[]>(groupPath(groupId) + '/assignments');
  return requireList(data).map((row) => {
    if (!isId(row?.lab_id) || typeof row.title !== 'string') invalid();
    return { ...row, deadline: nullableTimestamp(row.deadline) };
  });
}

// null снимает срок сдачи, сохраняя назначение.
export async function assignLab(groupId: string, labId: string, deadline: string | null) {
  const row = await apiRequest<Pick<GroupAssignment, 'lab_id' | 'deadline'>>(
    assignmentPath(groupId, labId),
    {
      method: 'PUT',
      withCsrf: true,
      body: { deadline },
    },
  );
  if (row?.lab_id !== labId) invalid();
  return { ...row, deadline: nullableTimestamp(row.deadline) };
}

export async function getAssignmentResults(
  groupId: string,
  labId: string,
  options?: PageOptions,
): Promise<AssignmentResult[]> {
  const data = await apiRequest<AssignmentResult[]>(
    assignmentPath(groupId, labId) + '/results?' + pageParams(options),
  );
  return requireList(data).map((row) => {
    if (!isId(row?.student_id) || typeof row.full_name !== 'string') invalid();
    return progress(row);
  });
}

export async function getStudentProgress(
  groupId: string,
  studentId: string,
  options?: PageOptions,
): Promise<StudentProgress[]> {
  const data = await apiRequest<StudentProgress[]>(
    studentPath(groupId, studentId) + '/progress?' + pageParams(options),
  );
  return requireList(data).map((row) => {
    if (!isId(row?.lab_id) || typeof row.title !== 'string') invalid();
    return progress(row);
  });
}

export async function getStudentAttempts(
  groupId: string,
  labId: string,
  studentId: string,
  options?: PageOptions,
): Promise<HistoryPageData> {
  const params = pageParams(options);
  params.set('include_total', 'true');
  const url =
    assignmentPath(groupId, labId) +
    '/students/' +
    encodeURIComponent(studentId) +
    '/submissions?' +
    params;
  const page = await groupHistory(url, params);
  if (page.items.some((item) => item.lab_id !== labId)) invalid();
  return page;
}

export async function getStudentHistory(
  groupId: string,
  studentId: string,
  options?: PageOptions,
): Promise<HistoryPageData> {
  const params = pageParams(options);
  return groupHistory(studentPath(groupId, studentId) + '/submissions?' + params, params);
}

async function groupHistory(url: string, params: URLSearchParams) {
  const page = requireHistoryPage(
    await apiRequest<HistoryPageData>(url),
    Number(params.get('limit')),
  );
  if (page.items.some((item) => item.is_trial)) invalid();
  return page;
}

export async function getStudentReport(
  groupId: string,
  submissionId: string,
): Promise<StudentReport> {
  const data = await apiRequest<StudentReport>(reportPath(groupId, submissionId));
  if (
    data?.id !== submissionId ||
    typeof data.source_code !== 'string' ||
    !['verilog', 'systemverilog'].includes(data.language)
  )
    invalid();
  return { ...data, run: requireRun(data.run, submissionId) };
}

export async function getStudentLogs(groupId: string, submissionId: string): Promise<RunLogs> {
  return requireLogs(await apiRequest<RunLogs>(reportPath(groupId, submissionId) + '/logs'));
}
