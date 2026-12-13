import { LabDetail, LabSummary } from '@/types';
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
  return lab;
}
