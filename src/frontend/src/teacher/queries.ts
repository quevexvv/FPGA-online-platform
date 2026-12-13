import { listTeacherLabs } from '@/api/teacherLabs';
import { listTeacherGroups } from '@/api/teacherGroups';
import { collect } from './data';
export const loadLabList = () => collect(listTeacherLabs, (row) => row.lab_id);
export const loadGroups = () => collect(listTeacherGroups, (row) => row.id);
