import React from 'react';
import { Button, makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { Link, Navigate, useSearchParams } from 'react-router';
import { HistoryRow } from '@/components/history/HistoryRow';
import { PAGE_SIZE, useHistory } from '@/hooks/useHistory';

const useStyles = makeStyles({
  page: {
    height: '100%',
    boxSizing: 'border-box',
    padding: '16px',
    overflowY: 'auto',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  card: {
    boxSizing: 'border-box',
    minHeight: '100%',
    padding: '28px 36px',
    '@media (max-width: 820px)': { padding: '16px' },
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  title: {
    margin: '0 0 24px',
    fontSize: '20px',
    fontWeight: '700',
    color: tokens.colorNeutralForeground1,
  },
  // Широкая таблица на узком экране прокручивается внутри карточки
  navigation: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: '20px',
  },
  scroll: {
    overflowX: 'auto',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
  },
  headCell: {
    padding: '0 16px 14px 0',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    textAlign: 'left',
    whiteSpace: 'nowrap',
    fontSize: '12px',
    fontWeight: '600',
    textTransform: 'uppercase',
    color: tokens.colorNeutralForeground2,
  },
  message: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
    padding: '64px 0',
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
  link: {
    color: tokens.colorBrandForeground1,
    fontWeight: '600',
    textDecoration: 'none',
  },
});

// Личная история сохраняется при смене роли. Счётчик и пагинацию задаёт сервер.
export const HistoryPage: React.FC<{ teacher?: boolean }> = ({ teacher }) => {
  const base = teacher ? '/teacher/history' : '/history';
  const styles = useStyles();
  const [params, setParams] = useSearchParams();
  const rawPage = params.get('page');
  const page = Number(rawPage ?? 1);
  const valid = Number.isSafeInteger(page) && page >= 1 && Number.isSafeInteger(page * PAGE_SIZE);
  const { data, error, retry } = useHistory(valid ? page : 1);
  const items = data?.items ?? null;
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  if (!valid) return <Navigate to={base} replace />;
  if (data && page > pages)
    return <Navigate to={pages === 1 ? base : base + '?page=' + pages} replace />;
  const go = (next: number) => setParams(next === 1 ? {} : { page: String(next) });

  let content: React.ReactNode;
  if (error && !data) {
    content = (
      <div className={styles.message} role="alert">
        {error}
        <Button onClick={retry}>Повторить</Button>
      </div>
    );
  } else if (items === null) {
    content = (
      <div className={styles.message}>
        <Spinner label="Загружаем историю..." />
      </div>
    );
  } else if (items.length === 0) {
    content = (
      <div className={styles.message}>
        {teacher ? 'У вас пока нет запусков' : 'Вы ещё не отправляли решений'}
        <Link to={teacher ? '/teacher/labs' : '/labs'} className={styles.link}>
          К списку лабораторных
        </Link>
      </div>
    );
  } else {
    content = (
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.headCell}>Дата и время</th>
              <th className={styles.headCell}>Лабораторная работа</th>
              <th className={styles.headCell}>Статус проверки</th>
              <th className={styles.headCell}>Время проверки</th>
              <th className={styles.headCell}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <HistoryRow key={item.id} item={item} page={page} base={base} />
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className={styles.page} key={page}>
      <section className={styles.card} aria-labelledby="history-title">
        <h1 id="history-title" className={styles.title}>
          {teacher ? 'Мои запуски и проверки' : 'История запусков и проверок'}
        </h1>
        {data && error && (
          <p role="alert">
            Не удалось обновить статусы. {error}{' '}
            <Button size="small" onClick={retry}>
              Повторить
            </Button>
          </p>
        )}
        {content}
        {data && pages > 1 && (
          <nav className={styles.navigation} aria-label="Страницы истории">
            <Button size="small" disabled={page === 1} onClick={() => go(1)}>
              В начало
            </Button>
            <Button disabled={page === 1} onClick={() => go(page - 1)}>
              Назад
            </Button>
            <span aria-live="polite">
              Страница {page} из {pages} · Всего {data.total}
            </span>
            <Button disabled={page === pages} onClick={() => go(page + 1)}>
              Далее
            </Button>
            <Button size="small" disabled={page === pages} onClick={() => go(pages)}>
              В конец
            </Button>
          </nav>
        )}
      </section>
    </div>
  );
};
