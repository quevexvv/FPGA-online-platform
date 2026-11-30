import React from 'react';
import {
  Button,
  Card,
  makeStyles,
  mergeClasses,
  Text,
  Title2,
  tokens,
} from '@fluentui/react-components';
import { Warning24Regular, ArrowClockwise24Regular } from '@fluentui/react-icons';
import { ThemeToggle, type ThemeToggleProps } from '@/components/ThemeToggle';
import { useAuthStyles } from './authStyles';

const useStyles = makeStyles({
  card: { maxWidth: '440px', gap: '16px', textAlign: 'center', alignItems: 'center' },
  icon: { color: tokens.colorStatusWarningForeground1, width: '48px', height: '48px' },
  description: { color: tokens.colorNeutralForeground2 },
  button: { width: '100%' },
});
interface ServerUnavailablePageProps extends ThemeToggleProps {
  message: string;
  onRetry: () => void;
}

export const ServerUnavailablePage: React.FC<ServerUnavailablePageProps> = ({
  message,
  onRetry,
  isDarkMode,
  onThemeToggle,
}) => {
  const styles = useStyles();
  const authStyles = useAuthStyles();
  return (
    <main className={authStyles.pageLayout}>
      <div className={authStyles.themeToolbar}>
        <ThemeToggle isDarkMode={isDarkMode} onThemeToggle={onThemeToggle} />
      </div>
      <Card className={mergeClasses(authStyles.card, styles.card)}>
        <Warning24Regular className={styles.icon} aria-hidden />
        <Title2 as="h1" align="center">
          Не удалось подключиться к платформе
        </Title2>
        <Text role="alert">{message}</Text>
        <Text className={styles.description}>
          Проверьте подключение к интернету или попробуйте немного позже.
        </Text>
        <Button
          className={styles.button}
          appearance="primary"
          size="large"
          icon={<ArrowClockwise24Regular />}
          onClick={onRetry}
        >
          Повторить
        </Button>
      </Card>
    </main>
  );
};
