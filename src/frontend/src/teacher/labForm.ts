import type { LabInput, LabVector } from '@/api/teacherLabs';
import type { LabKind } from '@/types';

export type VectorRow = Omit<LabVector, 'steps'> & { steps: string };
export type FormContent = Omit<LabInput, 'vectors'> & { vectors: VectorRow[] };
export function emptyRow(): VectorRow {
  return {
    is_public: false,
    reset_before: false,
    din: '0x000',
    steps: '0',
    expected_dout: '0x00000',
    mask: '0x3ffff',
  };
}

export function asForm(input: LabInput): FormContent {
  return { ...input, vectors: input.vectors.map((row) => ({ ...row, steps: String(row.steps) })) };
}

export function rowError(row: VectorRow, kind: LabKind) {
  if (!/^0x[0-3][0-9a-f]{2}$/.test(row.din)) return 'Введите din от 0x000 до 0x3ff';
  if (!/^0x[0-3][0-9a-f]{4}$/.test(row.expected_dout)) return 'Введите выход от 0x00000 до 0x3ffff';
  if (!/^0x[0-3][0-9a-f]{4}$/.test(row.mask) || row.mask === '0x00000')
    return 'Введите маску от 0x00001 до 0x3ffff';
  if (!/^\d+$/.test(row.steps) || Number(row.steps) > 65535)
    return 'Число тактов должно быть от 0 до 65535';
  if (kind === 'combinational' && (row.reset_before || Number(row.steps) !== 0))
    return 'Комбинационная схема не допускает сброс и такты';
  return null;
}

export function contentError(value: FormContent) {
  if (!value.title.trim() || Array.from(value.title.trim()).length > 200)
    return 'Введите название длиной до 200 символов';
  if (Array.from(value.description).length > 4000) return 'Сократите описание до 4000 символов';
  if (!value.statement.trim() || Array.from(value.statement.trim()).length > 32000)
    return 'Введите условие длиной до 32 000 символов';
  if (
    value.interface_description !== undefined &&
    (!value.interface_description.trim() || Array.from(value.interface_description).length > 4000)
  )
    return 'Введите описание интерфейса длиной до 4000 символов';
  if (
    value.template !== undefined &&
    (!value.template.trim() || Array.from(value.template).length > 65536)
  )
    return 'Введите шаблон длиной до 65 536 символов';
  for (const [i, row] of value.vectors.entries()) {
    const reason = rowError(row, value.kind);
    if (reason) return 'Тест ' + (i + 1) + '. ' + reason;
  }
  return null;
}
