import { useState } from 'react';
import {
  Button,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Select,
} from '@fluentui/react-components';
import { getLabs } from '@/api/labs';
import { assignLab, type GroupAssignment } from '@/api/teacherGroups';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { useLoad } from './data';
import { useTeacherStyles } from './styles';
import { LoadState } from './Shared';
import { toLocalInput, readDeadline } from './time';

interface Props {
  groupId: string;
  rows: GroupAssignment[];
  edit?: GroupAssignment;
  close: () => void;
  onSaved: () => void;
}

export function Assignments({ groupId, rows, edit, close, onSaved }: Props) {
  const s = useTeacherStyles();
  const labs = useLoad(getLabs);
  const [id, setId] = useState(edit?.lab_id ?? '');
  const [date, setDate] = useState(toLocalInput(edit?.deadline ?? null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unknown, setUnknown] = useState(false);
  const choices = labs.data?.filter((l) =>
    edit ? l.id === edit.lab_id : !rows.some((r) => r.lab_id === l.id),
  );
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!id || busy || unknown || !choices?.some((c) => c.id === id)) return;
    let deadline: string | null;
    try {
      deadline = readDeadline(date, edit?.deadline ?? null);
    } catch {
      setError('Проверьте срок сдачи');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await assignLab(groupId, id, deadline);
      onSaved();
    } catch (e) {
      const lost = isMutationOutcomeUnknown(e);
      setUnknown(lost);
      setError(
        lost
          ? 'Ответ не получен. Перед новой записью обновите назначения.'
          : describeApiError(e, 'Не удалось сохранить назначение'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className={s.stack} onSubmit={submit}>
      <h2 className={s.heading}>{edit ? 'Изменить срок группы' : 'Назначить работу группе'}</h2>
      {!choices ? (
        <LoadState {...labs} />
      ) : !choices.length ? (
        <p className={s.muted}>
          {edit
            ? 'Лабораторная снята с публикации. Изменить её срок сейчас нельзя.'
            : 'Нет новых опубликованных работ для назначения.'}
        </p>
      ) : (
        <>
          <div className={s.grid}>
            <Field label="Лабораторная работа" required>
              <Select
                required
                value={id}
                disabled={busy || !!edit}
                onChange={(_, d) => {
                  setId(d.value);
                  setError('');
                }}
              >
                {!edit && <option value="">Выберите работу</option>}
                {choices.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                    {choices.some((other) => other.id !== l.id && other.title === l.title)
                      ? ' · ' + l.id.slice(0, 8)
                      : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Срок для группы (Томск)">
              <Input
                type="datetime-local"
                value={date}
                disabled={busy}
                onChange={(_, d) => setDate(d.value)}
              />
            </Field>
          </div>
          <p className={s.muted}>
            Пустое поле оставляет назначение без группового срока. Если у работы есть общий срок,
            действует более ранняя дата. Сдача после срока доступна.
          </p>
        </>
      )}
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <div className={s.row}>
        <Button
          type="submit"
          appearance="primary"
          disabled={!id || busy || unknown || !choices?.length}
        >
          {busy ? 'Сохраняем…' : edit ? 'Сохранить срок' : 'Назначить'}
        </Button>
        <Button type="button" disabled={busy} onClick={close}>
          Отмена
        </Button>
      </div>
    </form>
  );
}
