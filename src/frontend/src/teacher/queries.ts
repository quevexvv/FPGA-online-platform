import { listTeacherLabs } from '@/api/teacherLabs';
import { ApiError } from '@/api/client';
import { listTeacherGroups, listGroupStudents } from '@/api/teacherGroups';
import { collect } from './data';
export const loadLabList = () => collect(listTeacherLabs, (row) => row.lab_id);
export const loadGroups = () => collect(listTeacherGroups, (row) => row.id);

export async function loadRoster(groupId: string) {
  const [groups, students] = await Promise.all([
    loadGroups(),
    collect(
      (options) => listGroupStudents(groupId, options),
      (row) => row.id,
    ),
  ]);
  const group = groups.find((g) => g.id === groupId);
  if (!group) throw new ApiError(404, 'Group not found');
  return { group, students };
}
