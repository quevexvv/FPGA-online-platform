import {
  Button,
  MessageBar,
  MessageBarBody,
  Spinner,
  mergeClasses,
} from '@fluentui/react-components';
import { ArrowLeft16Regular } from '@fluentui/react-icons';
import { Link } from 'react-router';
import type { TeacherDraft } from '@/api/teacherLabs';
import { useTeacherStyles } from './styles';

export function Back({ to, children }: { to: string; children: React.ReactNode }) {
  const s = useTeacherStyles();
  return (
    <Link className={s.back} to={to}>
      <ArrowLeft16Regular />
      {children}
    </Link>
  );
}

export function LoadState({ error, retry }: { error: string | null; retry: () => void }) {
  const s = useTeacherStyles();
  return error ? (
    <div className={s.row}>
      <MessageBar intent="error">
        <MessageBarBody>{error}</MessageBarBody>
      </MessageBar>
      <Button onClick={retry}>Повторить</Button>
    </div>
  ) : (
    <Spinner size="small" label="Загрузка…" />
  );
}

export function Publication({ lab }: { lab: TeacherDraft }) {
  const s = useTeacherStyles();
  const live = lab.active_id === lab.draft_id;
  return (
    <span
      className={mergeClasses(s.tag, live ? s.published : lab.active_id ? s.pending : undefined)}
    >
      {live ? 'Опубликована' : lab.active_id ? 'Есть изменения' : 'Черновик'}
    </span>
  );
}
