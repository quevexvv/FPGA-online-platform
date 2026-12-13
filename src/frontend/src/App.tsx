import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Button, FluentProvider, makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { customLightTheme, customDarkTheme } from '@/theme/themes';
import { AuthPage } from '@/pages/AuthPage';
import { RegistrationPage } from '@/pages/RegistrationPage';
import { ServerUnavailablePage } from '@/pages/ServerUnavailablePage';
import { Header } from '@/components/Header';
import { LabsPage } from '@/pages/LabsPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { LabTaskPage } from '@/pages/LabTaskPage';
import { useAuth } from '@/auth/AuthContext';

// Сохраняем выбранную тему между перезагрузками страницы
const THEME_STORAGE_KEY = 'fpga:theme';

function readTheme(): boolean {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

function saveTheme(isDarkMode: boolean) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDarkMode ? 'dark' : 'light');
  } catch {
    // Если хранилище недоступно, тема работает только в текущей вкладке
  }
}

// Рабочее пространство с редактором кода — самая тяжёлая страница (CodeMirror).
// Загружаем её отдельным файлом, только когда студент её открывает
const WorkspacePage = lazy(() =>
  import('@/pages/WorkspacePage').then((module) => ({ default: module.WorkspacePage })),
);

// Бронь с календарём и диалоговым окном тоже грузим отдельно: она нужна не каждый раз
const BookingPage = lazy(() =>
  import('@/pages/BookingPage').then((module) => ({ default: module.BookingPage })),
);

// Отчёт тоже показывает плату и редактор кода, поэтому грузим его отдельно
const ReportPage = lazy(() =>
  import('@/pages/ReportPage').then((module) => ({ default: module.ReportPage })),
);

const TeacherRoutes = lazy(() => import('@/teacher/TeacherRoutes'));

const useStyles = makeStyles({
  appContainer: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  pageSpinner: {
    height: '100%',
  },
  loadingScreen: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: tokens.colorNeutralBackground2,
  },
});

class PageBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" style={{ padding: 24 }}>
        <h2>Не удалось открыть страницу</h2>
        <p>Проверьте соединение и попробуйте загрузить страницу ещё раз.</p>
        <Button appearance="primary" onClick={() => window.location.reload()}>
          Перезагрузить страницу
        </Button>
      </section>
    );
  }
}

export const App: React.FC = () => {
  const { pathname } = useLocation();
  const styles = useStyles();
  const [isDarkMode, setIsDarkMode] = useState(readTheme);
  const { user, isLoading, startupError, retrySession } = useAuth();

  function handleThemeToggle() {
    const nextIsDarkMode = !isDarkMode;

    setIsDarkMode(nextIsDarkMode);
    saveTheme(nextIsDarkMode);
  }

  // Синхронизируем тему между открытыми вкладками браузера
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        setIsDarkMode(readTheme());
      }
    }

    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Встроенные элементы браузера (полосы прокрутки, выбор времени) Fluent не красит.
  // color-scheme подсказывает браузеру, в какой теме их рисовать
  useEffect(() => {
    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
  }, [isDarkMode]);

  return (
    <FluentProvider theme={isDarkMode ? customDarkTheme : customLightTheme}>
      {isLoading ? (
        // Пока сервер отвечает, вошёл ли пользователь, показываем индикатор загрузки
        <div className={styles.loadingScreen}>
          <Spinner label="Загрузка..." />
        </div>
      ) : startupError ? (
        <ServerUnavailablePage
          message={startupError}
          onRetry={retrySession}
          isDarkMode={isDarkMode}
          onThemeToggle={handleThemeToggle}
        />
      ) : !user ? (
        <Routes>
          <Route
            path="/register"
            element={<RegistrationPage isDarkMode={isDarkMode} onThemeToggle={handleThemeToggle} />}
          />
          <Route
            path="/login"
            element={<AuthPage isDarkMode={isDarkMode} onThemeToggle={handleThemeToggle} />}
          />
          <Route
            path="*"
            element={<AuthPage isDarkMode={isDarkMode} onThemeToggle={handleThemeToggle} />}
          />
        </Routes>
      ) : (
        <div className={styles.appContainer}>
          {/* Хэдер со всеми вкладками и кнопкой смены темы */}
          <Header isDarkMode={isDarkMode} onThemeToggle={handleThemeToggle} />

          {/* Тело страниц */}
          <main style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* Какую страницу показать, решает адрес в браузере.
                Пока загружается файл страницы, Suspense показывает индикатор */}
            <PageBoundary key={user.id + '/' + user.role + pathname}>
              <Suspense fallback={<Spinner className={styles.pageSpinner} label="Загрузка..." />}>
                {user.role === 'teacher' ? (
                  <TeacherRoutes />
                ) : (
                  <Routes>
                    <Route path="/" element={<Navigate to="/labs" replace />} />
                    <Route path="/labs" element={<LabsPage />} />
                    <Route path="/labs/:labId" element={<LabTaskPage />} />
                    <Route path="/workspace" element={<WorkspacePage />} />
                    <Route path="/workspace/:labId" element={<WorkspacePage />} />
                    <Route path="/booking" element={<BookingPage />} />
                    <Route path="/history" element={<HistoryPage />} />
                    <Route path="/history/:submissionId" element={<ReportPage />} />
                    {/* Любой неизвестный адрес ведёт к списку лабораторных */}
                    <Route path="*" element={<Navigate to="/labs" replace />} />
                  </Routes>
                )}
              </Suspense>
            </PageBoundary>
          </main>
        </div>
      )}
    </FluentProvider>
  );
};

export default App;
