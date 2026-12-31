import { useCallback, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { makeStyles, Select, tokens } from '@fluentui/react-components';
import { getLab } from '@/api/labs';
import { getTeacherLab } from '@/api/teacherLabs';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import type { OwnBooking } from '@/types';
import { bookingLabel, formatBookingTime } from '@/components/booking/bookingTime';
import { useBoardStatus, useServerNow } from '@/hooks/useBoardStatus';
import { useCurrentBooking } from '@/hooks/useCurrentBooking';
import { WorkspaceContent, type WorkspaceLab } from '@/pages/WorkspacePage';
import { Back, LoadState } from './Shared';
import { useLoad } from './data';
import { useTeacherStyles } from './styles';

const useStyles = makeStyles({
  page: {
    height: '100%',
    display: 'grid',
    gridTemplateRows: 'auto minmax(440px,1fr)',
    overflowY: 'auto',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  toolbar: {
    padding: '12px 16px 0',
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px 16px',
    fontSize: '13px',
  },
  title: { fontSize: '16px', fontWeight: '600', margin: 0, overflowWrap: 'anywhere' },
  booking: {
    marginLeft: 'auto',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '6px 12px',
  },
});

async function loadVersion(id: string, published: boolean) {
  const draft = await getTeacherLab(id);
  const { active_id, draft_id, content } = draft;
  if (published) {
    if (!active_id) throw new ApiError(409, 'Publication changed');
    const lab = await getLab(id);
    // Студенческий API не возвращает id версии. Проверяем, что публикация за это время не менялась.
    if ((await getTeacherLab(id)).active_id !== active_id)
      throw new ApiError(409, 'Publication changed');
    return {
      draft,
      version: active_id,
      lab: { ...lab, is_locked: false, blocked_reason: null },
      hasTests: true,
    };
  }
  const lab: WorkspaceLab = {
    id,
    kind: content.kind,
    title: content.title,
    statement: content.statement,
    template: content.template,
    interface_description: content.interface_description,
    is_locked: false,
    blocked_reason: null,
    open_examples: content.vectors.flatMap((v, vector_index) =>
      v.is_public ? [{ ...v, vector_index }] : [],
    ),
  };
  return { draft, version: draft_id, lab, hasTests: content.vectors.length > 0 };
}

function bookingHint(booking: OwnBooking | null, labId: string, now: number | null) {
  if (!booking) return 'Для запуска нужна бронь';
  if (booking.lab_id !== labId) return 'Забронирована другая работа';
  if (now === null) return 'Ожидаем время сервера';
  if (now < Date.parse(booking.starts_at)) return bookingLabel(booking);
  if (now >= Date.parse(booking.ends_at)) return 'Время брони истекло';
  return 'Бронь до ' + formatBookingTime(Date.parse(booking.ends_at)) + ' (Томск)';
}

export default function TrialPage() {
  const { labId: id = '' } = useParams();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const published = params.get('version') === 'published';
  const [pending, setPending] = useState(false);
  const s = useTeacherStyles();
  const style = useStyles();
  const version = useLoad(useCallback(() => loadVersion(id, published), [id, published]));
  const own = useCurrentBooking();
  const board = useBoardStatus();
  const now = useServerNow(board.clock);
  const back = '/teacher/labs/' + id;
  if (!version.data || !user)
    return (
      <div className={s.page}>
        <Back to={back}>К лабораторной</Back>
        <LoadState {...version} />
        {published && (
          <Link className={s.link} to={back + '/trial'}>
            Открыть черновик
          </Link>
        )}
      </div>
    );
  const { draft, lab, hasTests } = version.data;
  const booking = own.booking;
  const inWindow =
    !!booking &&
    booking.lab_id === id &&
    now !== null &&
    now >= Date.parse(booking.starts_at) &&
    now < Date.parse(booking.ends_at);
  const available = hasTests && inWindow && !own.error && !own.isChecking;
  const hint = !hasTests
    ? 'Сначала добавьте тесты в черновик'
    : own.error
      ? 'Не удалось проверить бронь'
      : !own.isLoaded || own.isChecking
        ? 'Проверяем бронь…'
        : bookingHint(booking, id, now);
  return (
    <div className={style.page}>
      <div className={style.toolbar}>
        <Back to={back}>К лабораторной</Back>
        <h1 className={style.title}>{lab.title}</h1>
        {draft.active_id && draft.active_id !== draft.draft_id ? (
          <Select
            aria-label="Версия для пробы"
            disabled={pending}
            value={published ? 'published' : 'draft'}
            onChange={(_, d) =>
              setParams(d.value === 'published' ? { version: 'published' } : {}, { replace: true })
            }
          >
            <option value="draft">Черновик</option>
            <option value="published">Опубликованная версия</option>
          </Select>
        ) : (
          <span className={s.tag}>{draft.active_id ? 'Опубликованная версия' : 'Черновик'}</span>
        )}
        <div className={style.booking}>
          <span role="status">{hint}</span>
          <Link className={s.link} to={'/teacher/board?lab=' + encodeURIComponent(id)}>
            {booking ? 'Моя бронь' : 'Забронировать стенд'}
          </Link>
        </div>
      </div>
      <WorkspaceContent
        key={version.data.version}
        lab={lab}
        userId={user.id}
        lastSubmission={null}
        trial={{
          versionId: version.data.version,
          available,
          onPending: setPending,
          refreshBooking: own.refresh,
        }}
      />
    </div>
  );
}
