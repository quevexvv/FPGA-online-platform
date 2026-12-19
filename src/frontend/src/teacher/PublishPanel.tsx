import { useState } from 'react';
import { Button, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ApiError } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { publishTeacherLab, unpublishTeacherLab, type TeacherDraft } from '@/api/teacherLabs';
import { LabExamples } from '@/components/labs/OpenExamples';
import { useTeacherStyles } from './styles';

export function PublishPanel({
  draft,
  disabled,
  onBusy,
  onChange,
  reload,
}: {
  draft: TeacherDraft;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onChange: (draft: TeacherDraft) => void;
  reload: () => void;
}) {
  const s = useTeacherStyles();
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState('');
  const examples = draft.content.vectors.flatMap(({ is_public: open, ...v }, vector_index) =>
    open ? [{ ...v, vector_index }] : [],
  );
  const published = draft.active_id === draft.draft_id;
  async function change(publish: boolean) {
    if (disabled || uncertain) return;
    const prompt = publish
      ? 'Опубликовать сохранённую версию для студентов?'
      : 'Снять работу с публикации? Студенты потеряют доступ к заданию.';
    if (!window.confirm(prompt)) return;
    onBusy(true);
    setError('');
    setNotice('');
    try {
      const action = publish ? publishTeacherLab : unpublishTeacherLab;
      onChange(await action(draft.lab_id, draft.draft_id));
      setNotice(publish ? 'Работа опубликована' : 'Публикация снята');
    } catch (e) {
      if (e instanceof ApiError && e.status === 503 && e.message.startsWith('Test catalog')) {
        setError('Сервер не смог сохранить набор тестов. Обратитесь к администратору стенда.');
      } else if (isMutationOutcomeUnknown(e) || (e instanceof ApiError && e.status === 409)) {
        setUncertain(true);
        setError('Проверьте текущую версию на сервере перед повторным действием.');
      } else setError(describeApiError(e, 'Не удалось изменить публикацию'));
    } finally {
      onBusy(false);
    }
  }
  return (
    <section className={s.card}>
      <div className={s.header}>
        <h2 className={s.heading}>Публикация</h2>
        <div className={s.row}>
          {draft.active_id && (
            <Button disabled={disabled || uncertain} onClick={() => change(false)}>
              Снять с публикации
            </Button>
          )}
          {!published && (
            <Button
              appearance="primary"
              disabled={disabled || uncertain || examples.length < 3}
              onClick={() => change(true)}
            >
              {draft.active_id ? 'Обновить публикацию' : 'Опубликовать'}
            </Button>
          )}
        </div>
      </div>
      <p className={s.muted}>
        {published
          ? 'Студентам доступна сохранённая версия.'
          : draft.active_id
            ? 'Студентам доступна предыдущая версия.'
            : 'Черновик доступен только вам.'}
        {examples.length < 3 ? ' Для публикации нужно минимум три открытых теста.' : ''}
        {disabled ? ' Публикуется только сохранённый черновик.' : ''}
      </p>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>
            {error}{' '}
            {uncertain && (
              <Button size="small" disabled={disabled} onClick={reload}>
                Загрузить с сервера
              </Button>
            )}
          </MessageBarBody>
        </MessageBar>
      )}
      {notice && (
        <p role="status" className={s.muted}>
          {notice}
        </p>
      )}
      <details>
        <summary style={{ cursor: 'pointer' }}>Предпросмотр сохранённого задания</summary>
        <div className={s.stack} style={{ paddingTop: 16 }}>
          <h3 className={s.heading}>{draft.content.title}</h3>
          <p className={s.text}>{draft.content.description}</p>
          <p className={s.text}>{draft.content.statement}</p>
          <p className={s.text}>{draft.content.interface_description}</p>
          <LabExamples key={draft.draft_id} kind={draft.content.kind} examples={examples} />
        </div>
      </details>
    </section>
  );
}
