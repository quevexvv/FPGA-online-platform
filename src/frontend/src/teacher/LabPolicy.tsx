import { useCallback, useEffect, useState } from 'react';
import { Button, Field, Input, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { getLabPolicy, updateLabPolicy, type LabPolicy } from '@/api/teacherLabs';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { useLoad } from './data';
import { LoadState } from './Shared';
import { useTeacherStyles } from './styles';
import { readDeadline, toLocalInput } from './time';

function PolicyForm({
  labId,
  initial,
  reload,
  onPendingChange,
}: {
  labId: string;
  initial: LabPolicy;
  reload: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const s = useTeacherStyles();
  const [stored, setStored] = useState(initial);
  const [min, setMin] = useState(String(initial.min_minutes));
  const [max, setMax] = useState(String(initial.max_minutes));
  const [position, setPosition] = useState(String(initial.position));
  const [deadline, setDeadline] = useState(toLocalInput(initial.deadline));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState(false);
  const dirty =
    min !== String(stored.min_minutes) ||
    max !== String(stored.max_minutes) ||
    position !== String(stored.position) ||
    deadline !== toLocalInput(stored.deadline);
  useEffect(() => {
    onPendingChange(dirty || saving);
    return () => onPendingChange(false);
  }, [dirty, saving, onPendingChange]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!dirty || saving || conflict) return;
    setError('');
    setSaved(false);
    if (
      ![min, max, position].every((v) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v))) ||
      Number(min) < 1 ||
      Number(max) > 1440 ||
      Number(max) < Number(min)
    ) {
      setError(
        'Проверьте порядок и длительность. Допустимы целые числа, от 1 до 1440 минут. Минимум не может превышать максимум.',
      );
      return;
    }
    let due: string | null;
    try {
      due = readDeadline(deadline, stored.deadline);
    } catch {
      setError('Проверьте срок сдачи');
      return;
    }
    let updating = false;
    setSaving(true);
    try {
      const latest = await getLabPolicy(labId);
      if (
        latest.position !== stored.position ||
        latest.min_minutes !== stored.min_minutes ||
        latest.max_minutes !== stored.max_minutes ||
        latest.deadline !== stored.deadline
      ) {
        setError('Настройки изменились в другой вкладке. Загрузите их и проверьте значения.');
        setConflict(true);
        return;
      }
      updating = true;
      const result = await updateLabPolicy(labId, {
        min_minutes: Number(min),
        max_minutes: Number(max),
        deadline: due,
        position: Number(position),
      });
      setStored(result);
      setDeadline(toLocalInput(result.deadline));
      setMin(String(result.min_minutes));
      setMax(String(result.max_minutes));
      setPosition(String(result.position));
      setSaved(true);
    } catch (e) {
      if (updating && isMutationOutcomeUnknown(e)) {
        setError('Сервер не подтвердил сохранение. Загрузите актуальные настройки.');
        setConflict(true);
      } else {
        setError(
          describeApiError(
            e,
            updating
              ? 'Не удалось сохранить настройки'
              : 'Не удалось проверить актуальность настроек',
          ),
        );
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className={s.stack}
      onSubmit={submit}
      onChange={() => {
        setSaved(false);
        if (!conflict) setError('');
      }}
    >
      <div className={s.grid}>
        <Field label="Порядок прохождения" hint="0 — вне очереди">
          <Input
            required
            type="number"
            min={0}
            step={1}
            value={position}
            disabled={saving}
            onChange={(_, d) => setPosition(d.value)}
          />
        </Field>
        <Field label="Общий срок сдачи (Томск)" hint="Пустое поле снимает общий срок">
          <Input
            type="datetime-local"
            value={deadline}
            disabled={saving}
            onChange={(_, d) => setDeadline(d.value)}
          />
        </Field>
        <Field label="Минимум брони, мин">
          <Input
            required
            type="number"
            min={1}
            max={1440}
            step={1}
            value={min}
            disabled={saving}
            onChange={(_, d) => setMin(d.value)}
          />
        </Field>
        <Field label="Максимум брони, мин">
          <Input
            required
            type="number"
            min={1}
            max={1440}
            step={1}
            value={max}
            disabled={saving}
            onChange={(_, d) => setMax(d.value)}
          />
        </Field>
      </div>
      <p className={s.muted}>
        Если задан срок группы, студент увидит более ранний из двух сроков. Сдать работу после срока
        можно.
      </p>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <div className={s.row}>
        <Button type="submit" disabled={!dirty || saving || conflict}>
          {saving ? 'Сохраняем…' : 'Сохранить настройки'}
        </Button>
        {saved && <span role="status">Настройки сохранены</span>}
        {conflict && (
          <Button type="button" onClick={reload}>
            Загрузить настройки
          </Button>
        )}
      </div>
    </form>
  );
}

export function PolicyPanel({
  labId,
  onPendingChange,
}: {
  labId: string;
  onPendingChange: (pending: boolean) => void;
}) {
  const query = useCallback(() => getLabPolicy(labId), [labId]);
  const load = useLoad(query);
  const s = useTeacherStyles();
  return (
    <section className={s.card}>
      <div>
        <h2 className={s.heading}>Порядок, срок и бронирование</h2>
        <p className={s.muted}>
          Сохраняются отдельно от черновика и сразу применяются к опубликованной работе.
        </p>
      </div>
      {load.data ? (
        <PolicyForm
          initial={load.data}
          labId={labId}
          reload={load.retry}
          onPendingChange={onPendingChange}
        />
      ) : (
        <LoadState {...load} />
      )}
    </section>
  );
}
