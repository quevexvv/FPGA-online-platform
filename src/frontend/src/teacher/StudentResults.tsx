import { useCallback, useRef } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { Button, Select } from '@fluentui/react-components';
import { getStudentHistory, getStudentAttempts, type StudentProgress } from '@/api/teacherGroups';
import { shortResult } from '@/components/report/reportResult';
import { StatusBadge } from '@/components/labs/StatusBadge';
import { useLoad } from './data';
import { LoadState } from './Shared';
import { useTeacherStyles } from './styles';
import { tomsk } from './time';

interface Ids {
  groupId: string;
  studentId: string;
}
const pageSize = 20;

function History({
  groupId,
  studentId,
  page,
  labId,
  title,
}: { page: number; labId: string; title: string } & Ids) {
  const s = useTeacherStyles();
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = useCallback(async () => {
    const options = { limit: pageSize, offset: (page - 1) * pageSize };
    if (!labId) {
      const result = await getStudentHistory(groupId, studentId, options);
      return {
        total: result.total,
        rows: result.items.map((item) => ({
          id: item.id,
          time: item.created_at,
          title: item.lab_title,
          status: shortResult(item).title,
        })),
      };
    }
    // Отдельный API попыток по работе возвращает только id и дату, без общего счётчика.
    const data = await getStudentAttempts(groupId, labId, studentId, {
      ...options,
      limit: pageSize + 1,
    });
    return {
      total: null,
      rows: data.map((item) => ({ id: item.id, time: item.created_at, title, status: null })),
    };
  }, [groupId, studentId, labId, page, title]);
  const load = useLoad(query);
  const result = load.data;
  const next = (n: number) => {
    const value = new URLSearchParams(params);
    if (n < 2) value.delete('page');
    else value.set('page', String(n));
    setParams(value);
  };
  if (!result) return <LoadState {...load} />;
  const last = result.total === null ? null : Math.max(1, Math.ceil(result.total / pageSize));
  if (last !== null && page > last)
    return <Navigate replace to={last === 1 ? '?view=progress' : '?view=progress&page=' + last} />;
  const hasNext = last === null ? result.rows.length > pageSize : page < last;
  return (
    <>
      {result.rows.length ? (
        <div className={s.scroll}>
          <table className={s.table} aria-label="История студента">
            <thead>
              <tr>
                <th>Отправка (Томск)</th>
                <th>Лабораторная</th>
                {!labId && <th>Результат</th>}
                <th>Отчёт</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.slice(0, pageSize).map((row) => (
                <tr key={row.id}>
                  <td>{tomsk(row.time)}</td>
                  <td>{row.title}</td>
                  {!labId && <td>{row.status}</td>}
                  <td>
                    <Link
                      className={s.link}
                      to={'/teacher/groups/' + groupId + '/submissions/' + row.id}
                      state={{ studentId, search, title: row.title, time: row.time }}
                    >
                      Открыть отчёт
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={s.empty}>{page > 1 ? 'На этой странице нет попыток' : 'Пока нет отправок'}</p>
      )}
      {(page > 1 || hasNext) && (
        <div className={s.row}>
          <Button disabled={page === 1} onClick={() => next(page - 1)}>
            Назад
          </Button>
          <span>
            Страница {page}
            {last ? ' из ' + last : ''}
          </span>
          <Button disabled={!hasNext} onClick={() => next(page + 1)}>
            Далее
          </Button>
        </div>
      )}
    </>
  );
}

export function StudentResults({ groupId, studentId, labs }: Ids & { labs: StudentProgress[] }) {
  const s = useTeacherStyles();
  const [params, setParams] = useSearchParams();
  const current = labs.find((l) => l.lab_id === params.get('lab'));
  const n = Number(params.get('page'));
  const page = Number.isSafeInteger(n) && n >= 1 && n < 100000000 ? n : 1;
  const historyTitle = useRef<HTMLHeadingElement>(null);
  function choose(labId: string) {
    setParams(labId ? { view: 'progress', lab: labId } : { view: 'progress' });
  }
  if (!labs.length)
    return (
      <section className={s.card}>
        <p className={s.empty}>Нет назначенных работ</p>
      </section>
    );
  return (
    <>
      <section className={s.card}>
        <h2 className={s.heading}>Назначенные лабораторные</h2>
        <div className={s.scroll}>
          <table className={s.table} aria-label="Прогресс студента">
            <thead>
              <tr>
                <th scope="col">Лабораторная</th>
                <th scope="col">Статус</th>
                <th scope="col">Попытки</th>
                <th scope="col">Последняя отправка (Томск)</th>
              </tr>
            </thead>
            <tbody>
              {labs.map((lab) => (
                <tr key={lab.lab_id}>
                  <td>{lab.title}</td>
                  <td>
                    <StatusBadge status={lab.status} />
                  </td>
                  <td>
                    {lab.attempts ? (
                      <Button
                        size="small"
                        appearance={current?.lab_id === lab.lab_id ? 'primary' : 'secondary'}
                        aria-label={'Посмотреть попытки по работе «' + lab.title + '»'}
                        onClick={() => {
                          choose(lab.lab_id);
                          historyTitle.current?.focus({ preventScroll: true });
                          historyTitle.current?.scrollIntoView({ block: 'start' });
                        }}
                      >
                        Открыть ({lab.attempts})
                      </Button>
                    ) : (
                      '0'
                    )}
                  </td>
                  <td>{lab.last_submitted_at ? tomsk(lab.last_submitted_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={s.card}>
        <div className={s.header}>
          <h2
            ref={historyTitle}
            tabIndex={-1}
            style={{ scrollMarginTop: '24px' }}
            className={s.heading}
          >
            История отправок
          </h2>
          <Select
            style={{ maxWidth: '100%' }}
            aria-label="Фильтр истории"
            value={current?.lab_id ?? ''}
            onChange={(_, d) => choose(d.value)}
          >
            <option value="">Все лабораторные</option>
            {labs.map((lab) => (
              <option key={lab.lab_id} value={lab.lab_id}>
                {lab.title}
              </option>
            ))}
          </Select>
        </div>
        <History
          studentId={studentId}
          groupId={groupId}
          labId={current?.lab_id ?? ''}
          title={current?.title ?? ''}
          page={page}
        />
      </section>
    </>
  );
}
