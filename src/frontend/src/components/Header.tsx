import React, { useState } from 'react';
import {
  Button,
  makeStyles,
  mergeClasses,
  MessageBar,
  MessageBarBody,
  tokens,
} from '@fluentui/react-components';
import { SignOut24Regular } from '@fluentui/react-icons';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { useAuth } from '@/auth/AuthContext';
import { NavLink } from 'react-router';

const useStyles = makeStyles({
  header: {
    height: '64px',
    // На узком экране боковые отступы уменьшаются с 32px до 16px
    padding: '0 clamp(16px, 2.5vw, 32px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    flexShrink: 0,
  },
  navContainer: {
    display: 'flex',
    // Расстояния «резиновые»: от 40px на широком экране до 16px на узком
    gap: 'clamp(16px, 2.5vw, 40px)',
    marginLeft: 'clamp(24px, 4vw, 72px)',
    // Если места не хватит даже так, вкладки прокручиваются, а не переносятся
    minWidth: 0,
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    // auto забирает всё свободное место и отодвигает кнопку темы к правому краю
    marginRight: 'auto',
  },
  navLink: {
    // Ссылка без подчёркивания, выглядит как вкладка
    textDecoration: 'none',
    fontSize: '15px',
    fontWeight: '500',
    padding: '4px 0',
    whiteSpace: 'nowrap',
    transition: 'color 0.2s',
  },
  navLinkActive: {
    fontWeight: '700',
    color: tokens.colorBrandForeground1,
  },
  navLinkInactive: {
    color: tokens.colorNeutralForeground2,
    ':hover': {
      color: tokens.colorNeutralForeground1,
    },
  },
  rightSection: {
    display: 'flex',
    flexShrink: 0,
    marginLeft: '16px',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: '8px',
  },
});

interface HeaderProps {
  isDarkMode: boolean;
  onThemeToggle: () => void;
}

export const Header: React.FC<HeaderProps> = ({ isDarkMode, onThemeToggle }) => {
  const styles = useStyles();
  const { user, signOut } = useAuth();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setLogoutError(null);
    try {
      await signOut();
    } catch {
      setLogoutError('Не удалось подтвердить выход. Проверьте соединение и повторите попытку.');
    } finally {
      setIsSigningOut(false);
    }
  };

  // Вкладки шапки: адрес страницы и подпись
  const navItems =
    user?.role === 'teacher'
      ? [
          { to: '/teacher/groups', label: 'Группы' },
          { to: '/teacher/labs', label: 'Мои лабораторные' },
          { to: '/teacher/board', label: 'Стенд' },
          { to: '/teacher/history', label: 'История' },
        ]
      : [
          { to: '/labs', label: 'Лабораторные' },
          { to: '/workspace', label: 'Рабочее пространство' },
          { to: '/booking', label: 'Бронь' },
          { to: '/history', label: 'История' },
        ];

  return (
    <>
      <header className={styles.header}>
        {user && <ProfileDialog key={user.id} user={user} disabled={isSigningOut} />}

        {/* Навигация сразу после имени */}
        <nav className={styles.navContainer}>
          {navItems.map((item) => (
            // NavLink сам знает, открыта ли его страница, и передаёт это в isActive
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                mergeClasses(
                  styles.navLink,
                  isActive ? styles.navLinkActive : styles.navLinkInactive,
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Кнопки темы и выхода в правом углу */}
        <div className={styles.rightSection}>
          <ThemeToggle isDarkMode={isDarkMode} onThemeToggle={onThemeToggle} />
          <Button
            appearance="subtle"
            icon={<SignOut24Regular />}
            data-leave-editor
            onClick={handleSignOut}
            disabled={isSigningOut}
            type="button"
            aria-label="Выйти"
            title="Выйти"
          />
        </div>
      </header>
      {logoutError && (
        <MessageBar intent="error">
          <MessageBarBody>{logoutError}</MessageBarBody>
        </MessageBar>
      )}
    </>
  );
};
