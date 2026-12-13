import React, { useEffect, useState } from 'react';
import {
  Button,
  makeStyles,
  mergeClasses,
  Spinner,
  ToggleButton,
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from '@fluentui/react-components';
import { useAssignments } from '@/hooks/useAssignments';
import { useAuth } from '@/auth/AuthContext';
import { getLabs } from '@/api/labs';
import { describeApiError } from '@/api/errorMessages';
import { LabKind, LabSummary } from '@/types';
import { StatusBadge } from '@/components/labs/StatusBadge';
import { Deadline } from '@/components/labs/Deadline';
import { LabAction } from '@/components/labs/LabAction';

// Подпись под названием: тип схемы из API
const kindLabels: Record<LabKind, string> = {
  combinational: 'Комбинационная схема',
  sequential: 'Последовательностная схема',
};

const useStyles = makeStyles({
  pageContainer: {
    padding: '16px',
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  mainCard: {
    width: '100%',
    flex: 1,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  titleContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px 16px',
    padding: '24px 32px 16px 32px',
    flexShrink: 0,
  },
  title: {
    fontSize: '20px',
    fontWeight: '700',
    color: tokens.colorNeutralForeground1,
    margin: 0,
  },
  // Прокручивается вся таблица вместе с заголовком, поэтому колонки всегда совпадают
  tableScroll: {
    flex: 1,
    overflowY: 'auto',
    padding: '0 32px',
    scrollbarWidth: 'thin',
    scrollbarColor: `${tokens.colorNeutralStroke1} transparent`,
  },
  table: {
    // Уже этой ширины таблица не сжимается, а прокручивается по горизонтали
    minWidth: '880px',
  },
  headerRow: {
    // Линию под заголовком рисует headerCell, потому что граница строки уезжает при прокрутке
    borderBottom: 'none',
  },
  headerCell: {
    // Заголовок остаётся на месте, пока список прокручивается под ним
    position: 'sticky',
    top: 0,
    zIndex: 1,
    height: 'auto',
    padding: '12px 16px 12px 0',
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: `inset 0 -1px 0 ${tokens.colorNeutralStroke1}`,
    fontSize: '12px',
    fontWeight: '600',
    color: tokens.colorNeutralForeground2,
    letterSpacing: '0.5px',
  },
  row: {
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
  },
  cell: {
    height: 'auto',
    padding: '20px 16px 20px 0',
  },
  labTitle: {
    fontWeight: '700',
    fontSize: '15px',
    color: tokens.colorNeutralForeground1,
  },
  assignment: { marginTop: '6px' },
  labSubtitle: {
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
    marginTop: '4px',
  },
  description: {
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
  stateMessage: {
    // Загрузка, ошибка и пустой список: сообщение по центру карточки
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '12px',
    padding: '32px',
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
});

export const LabsPage: React.FC = () => {
  const styles = useStyles();

  const { user } = useAuth();
  const assignments = useAssignments(user?.role === 'student');
  const [onlyAssigned, setOnlyAssigned] = useState(false);

  // null — список ещё не пришёл
  const [labs, setLabs] = useState<LabSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Счётчик попыток: увеличиваем его, чтобы загрузить список заново
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    // Если пользователь ушёл со страницы до ответа сервера, ответ игнорируем
    let ignore = false;

    getLabs()
      .then((data) => {
        if (!ignore) setLabs(data);
      })
      .catch((error: unknown) => {
        if (!ignore) setError(describeApiError(error, 'Не удалось загрузить список лабораторных'));
      });

    return () => {
      ignore = true;
    };
  }, [reloadCount]);

  // Повтор: сбрасываем ошибку (появится загрузка) и запускаем эффект заново
  const handleRetry = () => {
    setError(null);
    setReloadCount((count) => count + 1);
  };

  const assigned = labs?.filter((lab) => assignments.ids?.has(lab.id)) ?? [];
  const filtered = onlyAssigned && assigned.length > 0;
  // Колонки таблицы: подпись и доля ширины (в сумме 100%)
  const columns = [
    { key: 'title', label: '№ / НАЗВАНИЕ', width: '27%' },
    { key: 'description', label: 'ОПИСАНИЕ', width: '27%' },
    { key: 'deadline', label: 'СРОК СДАЧИ', width: '20%' },
    { key: 'status', label: 'СТАТУС', width: '13%' },
    { key: 'action', label: 'ДЕЙСТВИЕ', width: '13%' },
  ];

  return (
    <div className={styles.pageContainer}>
      <div className={styles.mainCard}>
        {/* Заголовок */}
        <div className={styles.titleContainer}>
          <h1 className={styles.title}>Список лабораторных работ</h1>
          {assignments.error ? (
            <div role="status">
              Назначения недоступны. {assignments.error}{' '}
              <Button size="small" onClick={assignments.retry}>
                Повторить
              </Button>
            </div>
          ) : (
            assigned.length > 0 && (
              <ToggleButton
                appearance={filtered ? 'primary' : 'secondary'}
                checked={filtered}
                onClick={() => setOnlyAssigned(!filtered)}
              >
                Назначены мне ({assigned.length})
              </ToggleButton>
            )
          )}
        </div>

        {error ? (
          <div className={styles.stateMessage} role="alert">
            {error}
            <Button onClick={handleRetry}>Повторить</Button>
          </div>
        ) : labs === null ? (
          <div className={styles.stateMessage}>
            <Spinner label="Загружаем лабораторные..." />
          </div>
        ) : labs.length === 0 ? (
          <div className={styles.stateMessage}>Лабораторных пока нет</div>
        ) : (
          // Таблица: заголовок и строки в одном контейнере прокрутки
          <div className={styles.tableScroll}>
            <Table aria-label="Список лабораторных работ" className={styles.table}>
              <TableHeader>
                <TableRow className={styles.headerRow}>
                  {columns.map((column) => (
                    <TableHeaderCell
                      key={column.key}
                      className={styles.headerCell}
                      style={{ width: column.width }}
                    >
                      {column.label}
                    </TableHeaderCell>
                  ))}
                </TableRow>
              </TableHeader>

              <TableBody>
                {(filtered ? assigned : labs).map((lab) => (
                  <TableRow key={lab.id} className={styles.row}>
                    {/* Название */}
                    <TableCell className={styles.cell}>
                      <div className={styles.labTitle}>{lab.title}</div>
                      <div className={styles.labSubtitle}>{kindLabels[lab.kind]}</div>
                      {assignments.ids?.has(lab.id) && (
                        <Badge className={styles.assignment} appearance="tint" color="brand">
                          Назначено
                        </Badge>
                      )}
                    </TableCell>

                    {/* Описание */}
                    <TableCell className={mergeClasses(styles.cell, styles.description)}>
                      {lab.description}
                    </TableCell>

                    {/* Срок сдачи */}
                    <TableCell className={styles.cell}>
                      <Deadline date={lab.deadline} />
                    </TableCell>
                    {/* Статус */}
                    <TableCell className={styles.cell}>
                      <StatusBadge status={lab.status} />
                    </TableCell>
                    {/* Действие */}
                    <TableCell className={styles.cell}>
                      <LabAction lab={lab} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
};
