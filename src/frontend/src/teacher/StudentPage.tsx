import { useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Button, makeStyles, ProgressBar, tokens } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ChevronDown20Regular,
  ChevronUp20Regular,
} from '@fluentui/react-icons';
import { ApiError } from '@/api/client';
import { getStudentProgress, type StudentProgress } from '@/api/teacherGroups';
import { collect, useLoad } from './data';
import { Back, LoadState } from './Shared';
import { loadRoster } from './queries';
import { StudentAvatar } from './GroupDirectory';
import { useTeacherStyles } from './styles';
import { StudentResults } from './StudentResults';

const useStyles = makeStyles({
  identity: {
    display: 'flex',
    alignItems: 'center',
    gap: '18px',
    minWidth: 0,
    flex: '1 1 270px',
  },
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '16px 32px',
    alignItems: 'center',
    borderTop: '1px solid ' + tokens.colorNeutralStroke2,
    paddingTop: '20px',
  },
  completed: {
    flex: '1 1 200px',
    maxWidth: '360px',
    display: 'grid',
    gap: '8px',
  },
  number: {
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
});

function Summary({ labs }: { labs: StudentProgress[] }) {
  const d = useStyles();
  const s = useTeacherStyles();
  const passed = labs.filter((lab) => lab.status === 'passed').length;
  const active = labs.filter((lab) => lab.status === 'in_progress').length;
  const attempts = labs.reduce((sum, lab) => sum + lab.attempts, 0);
  return (
    <div className={d.summary}>
      <div className={d.completed}>
        <div className={s.header}>
          <span className={s.muted}>Выполнено работ</span>
          <strong>
            {passed} из {labs.length}
          </strong>
        </div>
        <ProgressBar aria-label="Выполнено работ" value={labs.length ? passed / labs.length : 0} />
      </div>
      <div>
        <p className={s.muted}>В работе</p>
        <span className={d.number}>{active}</span>
      </div>
      <div>
        <p className={s.muted}>Не начато</p>
        <span className={d.number}>{labs.length - passed - active}</span>
      </div>
      <div>
        <p className={s.muted}>Всего попыток</p>
        <span className={d.number}>{attempts}</span>
      </div>
    </div>
  );
}

export default function StudentPage() {
  const { groupId = '', studentId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const expanded = params.get('view') === 'progress' || params.has('lab') || params.has('page');
  const s = useTeacherStyles();
  const d = useStyles();
  const query = useCallback(async () => {
    const { group, students } = await loadRoster(groupId);
    const student = students.find((person) => person.id === studentId);
    if (!student) throw new ApiError(404, 'Student not found');
    return { student, group };
  }, [groupId, studentId]);
  const load = useLoad(query);
  const loadProgress = useCallback(
    () =>
      collect(
        (page) => getStudentProgress(groupId, studentId, page),
        (lab) => lab.lab_id,
      ),
    [groupId, studentId],
  );
  const progress = useLoad(loadProgress);
  const data = load.data;
  return (
    <div className={s.page}>
      <section className={s.card}>
        <div className={s.header}>
          <Back to={'/teacher/groups/' + groupId}>К группе</Back>
          <Button
            appearance="subtle"
            icon={<ArrowClockwise20Regular />}
            onClick={() => {
              load.retry();
              progress.retry();
            }}
          >
            Обновить
          </Button>
        </div>
        {!data ? (
          <LoadState {...load} />
        ) : (
          <>
            <div className={s.header}>
              <div className={d.identity}>
                <StudentAvatar student={data.student} size={72} />
                <div style={{ minWidth: 0 }}>
                  <h1 className={s.title}>{data.student.full_name}</h1>
                  <p className={s.muted}>Группа {data.group.name}</p>
                </div>
              </div>
              <Button
                appearance="primary"
                iconPosition="after"
                icon={expanded ? <ChevronUp20Regular /> : <ChevronDown20Regular />}
                aria-expanded={expanded}
                onClick={() => setParams(expanded ? {} : { view: 'progress' })}
              >
                Успеваемость
              </Button>
            </div>
            {progress.data ? <Summary labs={progress.data} /> : <LoadState {...progress} />}
          </>
        )}
      </section>
      {data && expanded && progress.data && (
        <StudentResults groupId={groupId} studentId={studentId} labs={progress.data} />
      )}
    </div>
  );
}
