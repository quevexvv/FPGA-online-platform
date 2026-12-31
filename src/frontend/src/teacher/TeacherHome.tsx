import { Link, useNavigate } from 'react-router';
import { Add20Regular } from '@fluentui/react-icons';
import { useState } from 'react';
import { useCurrentBooking } from '@/hooks/useCurrentBooking';
import { TrialBooking } from './TrialBooking';
import { Button, Input, Select } from '@fluentui/react-components';
import { ArrowClockwise20Regular, Search20Regular } from '@fluentui/react-icons';
import { useBoardStatus, useServerNow } from '@/hooks/useBoardStatus';
import { BoardSchedule } from '@/components/booking/BoardSchedule';
import { SessionCard } from '@/components/booking/SessionCard';
import { getTomskToday, toDateKey } from '@/components/booking/bookingTime';
import { useLoad } from './data';
import { loadLabList } from './queries';
import { LoadState, Publication } from './Shared';
import { useTeacherStyles } from './styles';

export function TeacherLabs() {
  const s = useTeacherStyles();
  const labs = useLoad(loadLabList);
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const rows = labs.data?.filter(
    (lab) =>
      lab.content.title.toLowerCase().includes(search.trim().toLowerCase()) &&
      (status === 'all' ||
        (status === 'live'
          ? lab.active_id === lab.draft_id
          : status === 'draft'
            ? !lab.active_id
            : !!lab.active_id && lab.active_id !== lab.draft_id)),
  );
  return (
    <div className={s.page}>
      <section className={s.card}>
        <div className={s.header}>
          <h1 className={s.title}>Мои лабораторные</h1>
          <div className={s.row}>
            <Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={labs.retry}>
              Обновить
            </Button>
            <Button
              appearance="primary"
              icon={<Add20Regular />}
              onClick={() => navigate('/teacher/labs/new')}
            >
              Создать лабораторную
            </Button>
          </div>
        </div>
        {!rows ? (
          <LoadState {...labs} />
        ) : !labs.data?.length ? (
          <p className={s.empty}>У вас пока нет лабораторных работ.</p>
        ) : (
          <>
            <div className={s.row}>
              <Input
                className={s.search}
                type="search"
                aria-label="Поиск по названию"
                placeholder="Поиск по названию"
                contentBefore={<Search20Regular />}
                value={search}
                onChange={(_, d) => setSearch(d.value)}
              />
              <Select
                aria-label="Статус публикации"
                value={status}
                onChange={(_, d) => setStatus(d.value)}
              >
                <option value="all">Все статусы</option>
                <option value="live">Опубликованы</option>
                <option value="draft">Черновики</option>
                <option value="changed">Есть изменения</option>
              </Select>
            </div>
            {!rows.length ? (
              <p className={s.empty}>По этим условиям ничего не найдено.</p>
            ) : (
              <div className={s.scroll}>
                <table className={s.table} aria-label="Мои лабораторные">
                  <thead>
                    <tr>
                      <th>Название</th>
                      <th>Тип схемы</th>
                      <th>Открытых тестов</th>
                      <th>Скрытых</th>
                      <th>Статус</th>
                      <th>Проверка</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((lab) => {
                      const count = lab.content.vectors.filter((v) => v.is_public).length;
                      return (
                        <tr key={lab.lab_id}>
                          <td>
                            <Link className={s.link} to={'/teacher/labs/' + lab.lab_id}>
                              {lab.content.title}
                            </Link>
                          </td>
                          <td>
                            {lab.content.kind === 'sequential'
                              ? 'Последовательностная'
                              : 'Комбинационная'}
                          </td>
                          <td>{count}</td>
                          <td>{lab.content.vectors.length - count}</td>
                          <td>
                            <Publication lab={lab} />
                          </td>
                          <td>
                            <Link className={s.link} to={'/teacher/labs/' + lab.lab_id + '/trial'}>
                              Пробный запуск
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
export function TeacherBoard() {
  const s = useTeacherStyles();
  const board = useBoardStatus();
  const own = useCurrentBooking();
  const now = useServerNow(board.clock);
  return (
    <div className={s.page}>
      <SessionCard
        status={board.status}
        clock={board.clock}
        error={board.error}
        isRefreshing={board.isRefreshing}
        onRetry={board.refresh}
      />
      <TrialBooking own={own} now={now} refresh={board.refresh} />
      <section className={s.card}>
        <h2 className={s.heading}>Расписание стенда</h2>
        {now === null ? (
          <p className={s.muted}>Ожидаем время сервера.</p>
        ) : (
          <BoardSchedule
            today={toDateKey(getTomskToday(now))}
            bookingId={own.booking?.booking_id}
            readOnly
          />
        )}
      </section>
    </div>
  );
}
