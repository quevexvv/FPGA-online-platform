import { PolicyPanel } from './LabPolicy';
import { PublishPanel } from './PublishPanel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Button,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Select,
  Textarea,
  tokens,
} from '@fluentui/react-components';
import { Save20Regular } from '@fluentui/react-icons';
import { ApiError } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import {
  getTeacherLab,
  createTeacherLab,
  editTeacherLab,
  type TeacherDraft,
  type LabInput,
} from '@/api/teacherLabs';
import { CodeEditor } from '@/components/workspace/CodeEditor';
import { useTeacherStyles } from './styles';
import { Back, LoadState, Publication } from './Shared';
import { useLoad } from './data';
import { asForm, contentError, type FormContent } from './labForm';
import { VectorTable } from './VectorTable';

const useStyles = makeStyles({
  toolbar: {
    position: 'sticky',
    '@media (max-width: 700px)': { position: 'static' },
    top: '-16px',
    zIndex: 4,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    padding: '12px 20px',
    border: '1px solid ' + tokens.colorNeutralStroke2,
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  editor: {
    height: '250px',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusMedium,
    border: '1px solid ' + tokens.colorNeutralStroke1,
  },
});
const blank: LabInput = {
  title: '',
  description: '',
  statement: '',
  kind: 'combinational',
  vectors: [],
};

// Предупреждаем до ухода по ссылке или перезагрузки. Закрытые тесты не пишем в localStorage.
function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const leave = (e: MouseEvent) => {
      if (
        !(e.target instanceof Element) ||
        !e.target.closest('a[href], [data-leave-editor]') ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        e.button !== 0
      )
        return;
      if (!window.confirm('Покинуть страницу без сохранения изменений?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', leave, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', leave, true);
    };
  }, [dirty]);
}

function Editor({ initial, reload }: { initial?: TeacherDraft; reload?: () => void }) {
  const s = useTeacherStyles();
  const design = useStyles();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(initial);
  const [form, setForm] = useState(() => asForm(initial?.content ?? blank));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const dirty = JSON.stringify(form) !== JSON.stringify(asForm(draft?.content ?? blank));
  const [policyPending, setPolicyPending] = useState(false);
  useLeaveWarning(dirty || busy || policyPending);
  function patch(changes: Partial<FormContent>) {
    setForm((previous) => ({ ...previous, ...changes }));
    setSaved(false);
    if (!conflict) setMessage('');
  }
  async function save() {
    if (busy || conflict) return;
    const invalid = contentError(form);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    const input: LabInput = {
      ...form,
      title: form.title.trim(),
      statement: form.statement.trim(),
      vectors: form.vectors.map((row) => ({ ...row, steps: Number(row.steps) })),
    };
    setMessage('');
    setBusy(true);
    setSaved(false);
    try {
      const result = draft
        ? await editTeacherLab(draft.lab_id, draft.draft_id, input)
        : await createTeacherLab(input);
      if (!active.current) return;
      if (!draft) {
        navigate('/teacher/labs/' + result.lab_id, { replace: true });
        return;
      }
      setDraft(result);
      setForm(asForm(result.content));
      setSaved(true);
    } catch (e) {
      if (!active.current) return;
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        setMessage('Черновик уже изменён. Скопируйте нужные правки перед загрузкой новой версии.');
      } else if (isMutationOutcomeUnknown(e)) {
        setConflict(true);
        setMessage(
          'Ответ не получен. Проверьте сохранение в списке лабораторных перед повторной записью.',
        );
      } else setMessage(describeApiError(e, 'Не удалось сохранить черновик'));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <div className={s.page}>
      <div className={design.toolbar}>
        <div className={s.header}>
          <Back to="/teacher/labs">Мои лабораторные</Back>
          <div className={s.row}>
            {draft && <Publication lab={draft} />}
            {draft && (
              <Button
                disabled={busy || dirty || conflict || policyPending}
                title={
                  dirty || policyPending
                    ? 'Сначала сохраните изменения'
                    : 'Открыть редактор пробного решения'
                }
                onClick={() => navigate('/teacher/labs/' + draft.lab_id + '/trial')}
              >
                Пробный запуск
              </Button>
            )}
            {policyPending && <span className={s.muted}>Есть несохранённые настройки</span>}
            {dirty ? (
              <span className={s.muted}>Есть несохранённые изменения</span>
            ) : (
              saved && <span role="status">Черновик сохранён</span>
            )}
            <Button
              icon={<Save20Regular />}
              appearance="primary"
              disabled={busy || conflict || (!dirty && !!draft)}
              onClick={save}
            >
              {busy ? 'Сохраняем…' : 'Сохранить черновик'}
            </Button>
          </div>
        </div>
        {message && (
          <MessageBar intent="error">
            <MessageBarBody>
              {message}
              {conflict && (
                <Button
                  size="small"
                  onClick={() => {
                    if (window.confirm('Отбросить локальные изменения?')) {
                      if (reload) reload();
                      else navigate('/teacher/labs');
                    }
                  }}
                >
                  {reload ? 'Загрузить с сервера' : 'К списку'}
                </Button>
              )}
            </MessageBarBody>
          </MessageBar>
        )}
      </div>
      {draft && reload && (
        <PublishPanel
          key={draft.draft_id}
          draft={draft}
          onBusy={setBusy}
          onChange={setDraft}
          disabled={busy || dirty || conflict}
          reload={reload}
        />
      )}
      <section className={s.card}>
        <h1 className={s.title}>{draft ? 'Редактирование лабораторной' : 'Новая лабораторная'}</h1>
        <div className={s.grid}>
          <Field label="Название" required>
            <Input
              value={form.title}
              disabled={busy}
              onChange={(_, d) => patch({ title: d.value })}
            />
          </Field>
          <Field label="Тип схемы">
            <Select
              value={form.kind}
              disabled={busy}
              onChange={(_, d) => {
                const kind = d.value === 'sequential' ? 'sequential' : 'combinational';
                if (
                  kind === 'combinational' &&
                  form.vectors.some((r) => r.reset_before || r.steps !== '0')
                ) {
                  if (
                    !window.confirm(
                      'Для комбинационной схемы нужно убрать сброс и обнулить такты во всех тестах. Продолжить?',
                    )
                  )
                    return;
                  patch({
                    kind,
                    vectors: form.vectors.map((v) => ({ ...v, reset_before: false, steps: '0' })),
                  });
                } else patch({ kind });
              }}
            >
              <option value="combinational">Комбинационная</option>
              <option value="sequential">Последовательностная</option>
            </Select>
          </Field>
        </div>
        <Field label="Краткое описание">
          <Textarea
            rows={2}
            resize="vertical"
            disabled={busy}
            value={form.description}
            onChange={(_, d) => patch({ description: d.value })}
          />
        </Field>
        <Field label="Условие" required>
          <Textarea
            rows={5}
            resize="vertical"
            disabled={busy}
            value={form.statement}
            onChange={(_, d) => patch({ statement: d.value })}
          />
        </Field>
      </section>
      <section className={s.card}>
        <h2 className={s.heading}>Стартовый код</h2>
        <Field label="Интерфейс модуля">
          <Input
            value={form.interface_description ?? ''}
            placeholder="Стандартный интерфейс стенда"
            disabled={busy}
            onChange={(_, d) =>
              patch({ interface_description: !draft && !d.value ? undefined : d.value })
            }
          />
        </Field>
        <div
          className={design.editor}
          ref={(element) => {
            if (element) element.inert = busy;
          }}
        >
          <CodeEditor
            initialValue={initial?.content.template ?? ''}
            ariaLabel="Шаблон решения"
            onChange={(v) => patch({ template: !draft && !v ? undefined : v })}
          />
        </div>
        {!draft && (
          <p className={s.muted}>
            Если оставить интерфейс или шаблон пустым, сервер подставит стандартное значение при
            сохранении.
          </p>
        )}
      </section>
      <section className={s.card}>
        <VectorTable
          rows={form.vectors}
          kind={form.kind}
          disabled={busy}
          onChange={(vectors) => patch({ vectors })}
        />
      </section>
      {draft && <PolicyPanel labId={draft.lab_id} onPendingChange={setPolicyPending} />}
    </div>
  );
}

export default function LabEditor() {
  const { labId } = useParams();
  return labId ? <LoadedEditor labId={labId} /> : <Editor />;
}
function LoadedEditor({ labId }: { labId: string }) {
  const query = useCallback(() => getTeacherLab(labId), [labId]);
  const load = useLoad(query);
  const s = useTeacherStyles();
  if (!load.data)
    return (
      <div className={s.page}>
        <Back to="/teacher/labs">Мои лабораторные</Back>
        <LoadState {...load} />
      </div>
    );
  return <Editor initial={load.data} reload={load.retry} />;
}
