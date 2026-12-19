import { Assignment, LabDetail, LabSummary, OpenExample } from '@/types';
import { ApiConnectionError, apiRequest } from './client';

function validLab(lab: LabSummary): boolean {
  return (
    typeof lab?.id === 'string' &&
    !!lab.id &&
    typeof lab.title === 'string' &&
    typeof lab.description === 'string' &&
    ['combinational', 'sequential'].includes(lab.kind) &&
    typeof lab.is_demo === 'boolean' &&
    typeof lab.is_locked === 'boolean' &&
    (lab.deadline === null ||
      (typeof lab.deadline === 'string' && Number.isFinite(Date.parse(lab.deadline)))) &&
    ['not_started', 'in_progress', 'passed'].includes(lab.status) &&
    [null, 'deadline', 'previous_lab'].includes(lab.blocked_reason) &&
    Number.isInteger(lab.position)
  );
}

// В каталоге API по умолчанию только 20 работ. Загружаем страницы в порядке сервера.
export async function getLabs(): Promise<LabSummary[]> {
  const limit = 100;
  const labs = new Map<string, LabSummary>();
  for (let offset = 0; ; offset += limit) {
    const page = await apiRequest<LabSummary[]>('/labs?limit=' + limit + '&offset=' + offset);
    if (!Array.isArray(page) || !page.every(validLab))
      throw new ApiConnectionError('invalid-response');
    const before = labs.size;
    for (const lab of page) labs.set(lab.id, lab);
    if (page.length < limit) return Array.from(labs.values());
    if (labs.size === before) throw new ApiConnectionError('invalid-response');
  }
}

export function validExample(example: Omit<OpenExample, 'vector_index'>) {
  return (
    typeof example?.reset_before === 'boolean' &&
    typeof example.din === 'string' &&
    /^0x[0-3][0-9a-f]{2}$/i.test(example.din) &&
    Number.isSafeInteger(example.steps) &&
    example.steps >= 0 &&
    [example.expected_dout, example.mask].every(
      (word) => typeof word === 'string' && /^0x[0-3][0-9a-f]{4}$/i.test(word),
    )
  );
}

export async function getLab(labId: string): Promise<LabDetail> {
  const lab = await apiRequest<LabDetail>('/labs/' + encodeURIComponent(labId));
  if (
    !validLab(lab) ||
    lab.id !== labId ||
    typeof lab.statement !== 'string' ||
    typeof lab.template !== 'string' ||
    typeof lab.interface_description !== 'string'
  )
    throw new ApiConnectionError('invalid-response');
  const examples = lab.open_examples === undefined ? [] : lab.open_examples;
  if (
    !Array.isArray(examples) ||
    !examples.every(
      (row) => validExample(row) && Number.isSafeInteger(row.vector_index) && row.vector_index >= 0,
    )
  )
    throw new ApiConnectionError('invalid-response');
  return { ...lab, open_examples: examples };
}

// Назначения могут повторяться для разных групп. Итоговый дедлайн уже вычислен в /labs.
export async function getMyAssignments(): Promise<Assignment[]> {
  const limit = 100;
  const rows = new Map<string, Assignment>();
  for (let offset = 0; ; offset += limit) {
    const page = await apiRequest<Assignment[]>(
      '/me/assignments?limit=' + limit + '&offset=' + offset,
    );
    if (
      !Array.isArray(page) ||
      !page.every(
        (item) =>
          typeof item?.group_id === 'string' &&
          !!item.group_id &&
          typeof item.lab_id === 'string' &&
          !!item.lab_id &&
          typeof item.title === 'string' &&
          (item.deadline === null ||
            (typeof item.deadline === 'string' && Number.isFinite(Date.parse(item.deadline)))),
      )
    ) {
      throw new ApiConnectionError('invalid-response');
    }
    const before = rows.size;
    for (const item of page) rows.set(item.group_id + '/' + item.lab_id, item);
    if (page.length < limit) return Array.from(rows.values());
    if (before === rows.size) throw new ApiConnectionError('invalid-response');
  }
}
