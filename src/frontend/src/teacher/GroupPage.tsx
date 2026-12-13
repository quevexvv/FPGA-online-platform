import { useCallback, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Button, Input, makeStyles, Tab, TabList, tokens } from '@fluentui/react-components';
import { Add20Regular, ArrowClockwise20Regular, Search20Regular } from '@fluentui/react-icons';
import {
  getAssignmentResults,
  listGroupAssignments,
  type GroupAssignment,
  type GroupStudent,
} from '@/api/teacherGroups';
import { StatusBadge } from '@/components/labs/StatusBadge';
import { useTeacherStyles } from './styles';
import { Back, LoadState } from './Shared';
import { collect, useLoad } from './data';
import { loadRoster } from './queries';
import { Roster } from './GroupDirectory';
import { tomsk } from './time';
import { Assignments } from './Assignments';

const useStyles = makeStyles({
  name: {
    position: 'sticky',
    left: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: '1px 0 ' + tokens.colorNeutralStroke2,
    width: '220px',
    zIndex: 1,
  },
  col: { minWidth: '162px', maxWidth: '250px', overflowWrap: 'anywhere' },
  mark: { display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' },
});

// Ограничиваем число одновременных запросов результатами видимых работ.
const perPage = 4;
function Results({
  id,
  students,
  assignments,
  edit,
}: {
  id: string;
  students: GroupStudent[];
  assignments: GroupAssignment[];
  edit: (assignment: GroupAssignment) => void;
}) {
  const s = useTeacherStyles();
  const design = useStyles();
  const [start, setStart] = useState(0);
  const [search, setSearch] = useState('');
  const visible = useMemo(() => assignments.slice(start, start + perPage), [start, assignments]);
  const query = useCallback(
    async () =>
      Promise.all(
        visible.map(async (lab) => {
          const rows = await collect(
            (page) => getAssignmentResults(id, lab.lab_id, page),
            (row) => row.student_id,
          );
          return new Map(rows.map((row) => [row.student_id, row]));
        }),
      ),
    [id, visible],
  );
  const results = useLoad(query);
  const filtered = students.filter((r) =>
    r.full_name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <section className={s.card}>
      <div className={s.header}>
        <h2 className={s.heading}>Успеваемость</h2>
        <Input
          type="search"
          className={s.search}
          contentBefore={<Search20Regular />}
          placeholder="Поиск по имени"
          aria-label="Поиск по имени"
          value={search}
          onChange={(_, d) => setSearch(d.value)}
        />
      </div>
      {!visible.length && <p className={s.muted}>У группы ещё нет назначенных лабораторных.</p>}
      {assignments.length > perPage && (
        <div className={s.row}>
          <Button disabled={!start} onClick={() => setStart(start - perPage)}>
            Предыдущие
          </Button>
          <span>
            Работы {start + 1}–{start + visible.length} из {assignments.length}
          </span>
          <Button
            disabled={start + perPage >= assignments.length}
            onClick={() => setStart(start + perPage)}
          >
            Следующие
          </Button>
        </div>
      )}
      <div className={s.scroll}>
        <table className={s.table} aria-label="Успеваемость группы">
          <thead>
            <tr>
              <th scope="col" style={{ left: 0, zIndex: 3 }}>
                Студент
              </th>
              {visible.map((l) => (
                <th key={l.lab_id} scope="col">
                  <div className={design.col}>
                    <div>{l.title}</div>
                    <div className={s.muted}>
                      {l.deadline ? tomsk(l.deadline) : 'Без срока группы'}
                    </div>
                    <Button size="small" appearance="subtle" onClick={() => edit(l)}>
                      Изменить срок
                    </Button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((person) => (
              <tr key={person.id}>
                <td className={design.name}>
                  <Link className={s.link} to={'/teacher/groups/' + id + '/students/' + person.id}>
                    {person.full_name}
                  </Link>
                </td>
                {visible.map((lab, j) => {
                  const row = results.data?.[j]?.get(person.id);
                  return (
                    <td key={lab.lab_id}>
                      {row ? (
                        <Link
                          className={s.link}
                          to={
                            '/teacher/groups/' +
                            id +
                            '/students/' +
                            person.id +
                            '?view=progress&lab=' +
                            lab.lab_id
                          }
                        >
                          <span className={design.mark}>
                            <StatusBadge status={row.status} />
                            <span className={s.muted}>Попыток — {row.attempts}</span>
                          </span>
                        </Link>
                      ) : (
                        <span title="Нет данных">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!results.data && <LoadState {...results} />}
      {!filtered.length && (
        <p className={s.empty}>
          {students.length ? 'Студент не найден' : 'В группе пока нет студентов'}
        </p>
      )}
      {visible.length > 0 && (
        <p className={s.muted}>
          Сроки группы указаны по Томску. Статус каждой работы определяет сервер.
        </p>
      )}
    </section>
  );
}

export default function GroupPage() {
  const { groupId = '' } = useParams();
  const s = useTeacherStyles();
  const [params, setParams] = useSearchParams();
  const resultsOpen = params.get('tab') === 'results';
  const query = useCallback(() => loadRoster(groupId), [groupId]);
  const listAssignments = useCallback(() => listGroupAssignments(groupId), [groupId]);
  const assignments = useLoad(listAssignments);
  const load = useLoad(query);
  const [selection, setSelection] = useState<GroupAssignment | null | undefined>(undefined);
  const [notice, setNotice] = useState('');
  function choose(row: GroupAssignment | null) {
    setNotice('');
    setSelection(row);
  }
  const data = load.data;
  return (
    <div className={s.page}>
      <section className={s.card}>
        <Back to="/teacher/groups">Мои группы</Back>
        {!data ? (
          <LoadState {...load} />
        ) : (
          <>
            <div className={s.header}>
              <div>
                <h1 className={s.title}>Группа {data.group.name}</h1>
                <p className={s.muted}>
                  Студентов — {data.students.length}
                  {assignments.data && <> · Назначено работ — {assignments.data.length}</>}
                </p>
              </div>
              <div className={s.row}>
                <Button
                  appearance="subtle"
                  icon={<ArrowClockwise20Regular />}
                  disabled={selection !== undefined}
                  onClick={() => {
                    setNotice('');
                    load.retry();
                    assignments.retry();
                  }}
                >
                  Обновить
                </Button>
                <Button
                  appearance="primary"
                  icon={<Add20Regular />}
                  disabled={selection !== undefined || !assignments.data}
                  onClick={() => choose(null)}
                >
                  Назначить работу
                </Button>
              </div>
            </div>
            {selection === undefined && (
              <TabList
                aria-label="Раздел группы"
                selectedValue={resultsOpen ? 'results' : 'students'}
                onTabSelect={(_, d) => {
                  setNotice('');
                  setParams(d.value === 'results' ? { tab: 'results' } : {});
                }}
              >
                <Tab value="students">Студенты</Tab>
                <Tab value="results">Работы и результаты</Tab>
              </TabList>
            )}
            {notice && (
              <p role="status" className={s.muted}>
                {notice}
              </p>
            )}
            {selection !== undefined && assignments.data && (
              <Assignments
                groupId={groupId}
                rows={assignments.data}
                edit={selection ?? undefined}
                close={() => setSelection(undefined)}
                onSaved={() => {
                  setSelection(undefined);
                  setNotice(selection ? 'Срок группы сохранён' : 'Работа назначена группе');
                  assignments.retry();
                  setParams({ tab: 'results' }, { replace: resultsOpen });
                }}
              />
            )}
          </>
        )}
      </section>
      {data &&
        selection === undefined &&
        (resultsOpen ? (
          assignments.data ? (
            <Results
              id={groupId}
              students={data.students}
              assignments={assignments.data}
              edit={choose}
            />
          ) : (
            <section className={s.card}>
              <LoadState {...assignments} />
            </section>
          )
        ) : (
          <>
            {assignments.error && <LoadState {...assignments} />}
            <Roster groupId={groupId} students={data.students} />
          </>
        ))}
    </div>
  );
}
