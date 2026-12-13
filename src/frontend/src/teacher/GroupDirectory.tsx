import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar, Button, Input, makeStyles, tokens } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ChevronRight20Regular,
  PeopleTeam20Regular,
  Search20Regular,
} from '@fluentui/react-icons';
import type { GroupStudent } from '@/api/teacherGroups';
import { useTeacherStyles } from './styles';
import { useLoad } from './data';
import { loadGroups } from './queries';
import { LoadState } from './Shared';

const useStyles = makeStyles({
  list: { listStyle: 'none', margin: 0, padding: 0 },
  item: { '& + li': { borderTop: '1px solid ' + tokens.colorNeutralStroke2 } },
  entry: {
    display: 'flex',
    gap: '14px',
    padding: '12px 10px',
    alignItems: 'center',
    textDecoration: 'none',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    borderRadius: tokens.borderRadiusMedium,
    '&:hover': { backgroundColor: tokens.colorSubtleBackgroundHover },
    '&:focus-visible': { outlineOffset: '-2px', outline: '2px solid ' + tokens.colorBrandStroke1 },
  },
  label: { flex: 1, overflowWrap: 'anywhere' },
  arrow: { color: tokens.colorNeutralForeground3, flexShrink: 0 },
  icon: {
    width: '36px',
    height: '36px',
    flexShrink: 0,
    display: 'grid',
    placeItems: 'center',
    color: tokens.colorBrandForeground1,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
  },
});

function DirectoryEntry({
  label,
  to,
  children,
}: {
  label: string;
  to: string;
  children: React.ReactNode;
}) {
  const d = useStyles();
  return (
    <li className={d.item}>
      <Link to={to} className={d.entry}>
        {children}
        <span className={d.label}>{label}</span>
        <ChevronRight20Regular className={d.arrow} aria-hidden />
      </Link>
    </li>
  );
}

export function TeacherGroups() {
  const s = useTeacherStyles();
  const d = useStyles();
  const groups = useLoad(loadGroups);
  const [query, setQuery] = useState('');
  const filtered = groups.data?.filter((g) =>
    g.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className={s.page}>
      <section className={s.card}>
        <div className={s.header}>
          <div className={s.row}>
            <h1 className={s.title}>Мои группы</h1>
            {groups.data && <span className={s.tag}>{groups.data.length}</span>}
          </div>
          <div className={s.row}>
            {groups.data && (groups.data.length > 6 || query) && (
              <Input
                type="search"
                aria-label="Поиск группы"
                placeholder="Поиск группы"
                contentBefore={<Search20Regular />}
                value={query}
                onChange={(_, d) => setQuery(d.value)}
              />
            )}
            <Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={groups.retry}>
              Обновить
            </Button>
          </div>
        </div>
        {!filtered ? (
          <LoadState {...groups} />
        ) : !filtered.length ? (
          <p className={s.empty}>
            {groups.data?.length
              ? 'Группа не найдена'
              : 'За вами пока не закреплены группы. Обратитесь к администратору.'}
          </p>
        ) : (
          <ul className={d.list} aria-label="Мои группы">
            {filtered.map((g) => (
              <DirectoryEntry key={g.id} label={g.name} to={'/teacher/groups/' + g.id}>
                <span className={d.icon}>
                  <PeopleTeam20Regular aria-hidden />
                </span>
              </DirectoryEntry>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// Пока API не передаёт фото, Avatar показывает инициалы. При ошибке загрузки он также вернётся к ним.
function photoUrl(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin === window.location.origin && /^https?:$/.test(url.protocol)) return url.href;
  } catch {
    return;
  }
}

export function StudentAvatar({ student, size }: { student: GroupStudent; size: 36 | 72 }) {
  const src = photoUrl(student.avatar_url);
  return (
    <Avatar
      aria-hidden
      name={student.full_name}
      color="brand"
      size={size}
      image={src ? { src, loading: 'lazy' } : undefined}
    />
  );
}

export function Roster({ groupId, students }: { groupId: string; students: GroupStudent[] }) {
  const s = useTeacherStyles();
  const d = useStyles();
  const [search, setSearch] = useState('');
  const filtered = students.filter((person) =>
    person.full_name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <section className={s.card}>
      <div className={s.header}>
        <h2 className={s.heading}>Список студентов</h2>
        <Input
          type="search"
          className={s.search}
          contentBefore={<Search20Regular />}
          placeholder="Поиск по имени или фамилии"
          aria-label="Поиск студента"
          value={search}
          onChange={(_, data) => setSearch(data.value)}
        />
      </div>
      {filtered.length ? (
        <ul className={d.list} aria-label="Список студентов">
          {filtered.map((person) => (
            <DirectoryEntry
              key={person.id}
              label={person.full_name}
              to={'/teacher/groups/' + groupId + '/students/' + person.id}
            >
              <StudentAvatar student={person} size={36} />
            </DirectoryEntry>
          ))}
        </ul>
      ) : (
        <p className={s.empty}>
          {students.length ? 'Студент не найден' : 'В группе пока нет студентов'}
        </p>
      )}
    </section>
  );
}
