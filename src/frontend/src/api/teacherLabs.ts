import type { LabKind, OpenExample } from '@/types';
import { apiRequest } from './client';
import { validExample } from './labs';
import {
  invalid,
  isCount,
  isId,
  nullableTimestamp,
  pageParams,
  requireList,
  type PageOptions,
} from './teacherCommon';

export type LabVector = Omit<OpenExample, 'vector_index'> & { is_public: boolean };
export interface LabContent {
  title: string;
  description: string;
  statement: string;
  template: string;
  interface_description: string;
  kind: LabKind;
  vectors: LabVector[];
}

// Если поля шаблона не переданы, API создаёт их или сохраняет предыдущие.
export type LabInput = Omit<LabContent, 'template' | 'interface_description'> &
  Partial<Pick<LabContent, 'template' | 'interface_description'>>;

export interface TeacherDraft {
  lab_id: string;
  draft_id: string;
  active_id: string | null;
  content: LabContent;
}

export interface LabPolicy {
  min_minutes: number;
  max_minutes: number;
  position: number;
  deadline: string | null;
}

function requireDraft(draft: TeacherDraft, labId?: string): TeacherDraft {
  const data = draft?.content;
  if (
    !isId(draft?.lab_id) ||
    (labId !== undefined && draft.lab_id !== labId) ||
    !isId(draft.draft_id) ||
    !(draft.active_id === null || isId(draft.active_id)) ||
    typeof data?.title !== 'string' ||
    typeof data.description !== 'string' ||
    typeof data.statement !== 'string' ||
    typeof data.template !== 'string' ||
    typeof data.interface_description !== 'string' ||
    !['combinational', 'sequential'].includes(data.kind) ||
    !Array.isArray(data.vectors) ||
    !data.vectors.every((v) => validExample(v) && typeof v.is_public === 'boolean')
  )
    invalid();
  return draft;
}

const draftPath = (id: string) => '/teacher/labs/' + encodeURIComponent(id);
const policyPath = (id: string) => '/labs/' + encodeURIComponent(id) + '/policy';

export async function listTeacherLabs(options?: PageOptions): Promise<TeacherDraft[]> {
  const data = await apiRequest<TeacherDraft[]>('/teacher/labs?' + pageParams(options));
  return requireList(data).map((row) => requireDraft(row));
}

export async function getTeacherLab(labId: string): Promise<TeacherDraft> {
  return requireDraft(await apiRequest<TeacherDraft>(draftPath(labId)), labId);
}

export async function createTeacherLab(content: LabInput): Promise<TeacherDraft> {
  return requireDraft(
    await apiRequest<TeacherDraft>('/teacher/labs', {
      method: 'POST',
      withCsrf: true,
      body: content,
    }),
  );
}

// Сохраняем именно открытую версию. При 409 решение о повторной записи принимает преподаватель.
export async function editTeacherLab(
  labId: string,
  draftId: string,
  content: LabInput,
): Promise<TeacherDraft> {
  const data = await apiRequest<TeacherDraft>(draftPath(labId), {
    method: 'PUT',
    withCsrf: true,
    body: { draft_id: draftId, content },
  });
  return requireDraft(data, labId);
}

async function changePublication(labId: string, draftId: string, action: 'publish' | 'unpublish') {
  const data = await apiRequest<TeacherDraft>(draftPath(labId) + '/' + action, {
    method: 'POST',
    withCsrf: true,
    body: { draft_id: draftId },
  });
  const result = requireDraft(data, labId);
  if (result.draft_id !== draftId || result.active_id !== (action === 'publish' ? draftId : null))
    invalid();
  return result;
}

export function publishTeacherLab(labId: string, draftId: string) {
  return changePublication(labId, draftId, 'publish');
}
export function unpublishTeacherLab(labId: string, draftId: string) {
  return changePublication(labId, draftId, 'unpublish');
}

function requirePolicy(policy: LabPolicy): LabPolicy {
  if (
    !isCount(policy?.min_minutes) ||
    policy.min_minutes < 1 ||
    !isCount(policy.max_minutes) ||
    policy.max_minutes < policy.min_minutes ||
    !isCount(policy.position)
  )
    invalid();
  return { ...policy, deadline: nullableTimestamp(policy.deadline) };
}

export async function getLabPolicy(labId: string): Promise<LabPolicy> {
  return requirePolicy(await apiRequest<LabPolicy>(policyPath(labId)));
}

export async function updateLabPolicy(labId: string, policy: LabPolicy): Promise<LabPolicy> {
  return requirePolicy(
    await apiRequest<LabPolicy>(policyPath(labId), {
      method: 'PUT',
      withCsrf: true,
      body: policy,
    }),
  );
}
