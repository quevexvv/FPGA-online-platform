import React from 'react';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import {
  Checkmark12Filled,
  Clock12Regular,
  Dismiss12Filled,
  Info12Filled,
  Warning12Filled,
} from '@fluentui/react-icons';
import { Link } from 'react-router';
import { ResultTone, shortResult } from '@/components/report/reportResult';
import { HistoryItem } from '@/types';

const useStyles = makeStyles({
  cell: {
    padding: '24px 16px 24px 0',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    fontSize: '14px',
    color: tokens.colorNeutralForeground1,
  },
  lab: {
    fontWeight: '600',
  },
  // Бейдж статуса: цветная «таблетка» со значком
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 12px',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '600',
  },
  link: {
    fontSize: '13px',
    fontWeight: '600',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    ':hover': { textDecoration: 'underline' },
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
  // Цвета по итогу проверки: у бейджа фон и текст, у ссылки только текст
  successBadge: {
    color: tokens.colorStatusSuccessForeground1,
    backgroundColor: tokens.colorStatusSuccessBackground1,
  },
  warningBadge: {
    color: tokens.colorStatusWarningForeground1,
    backgroundColor: tokens.colorStatusWarningBackground1,
  },
  errorBadge: {
    color: tokens.colorStatusDangerForeground1,
    backgroundColor: tokens.colorStatusDangerBackground1,
  },
  infoBadge: {
    color: tokens.colorPaletteBlueForeground2,
    backgroundColor: tokens.colorPaletteBlueBackground2,
  },
  pendingBadge: {
    color: tokens.colorNeutralForeground2,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  successLink: { color: tokens.colorStatusSuccessForeground1 },
  warningLink: { color: tokens.colorStatusWarningForeground1 },
  errorLink: { color: tokens.colorStatusDangerForeground1 },
  infoLink: { color: tokens.colorPaletteBlueForeground2 },
  pendingLink: { color: tokens.colorBrandForeground1 },
});

const toneIcons: Record<ResultTone, React.ReactNode> = {
  success: <Checkmark12Filled />,
  warning: <Warning12Filled />,
  error: <Dismiss12Filled />,
  info: <Info12Filled />,
  pending: <Clock12Regular />,
};

// «24.10.2026 18:40»
function formatDateTime(isoDate: string): string {
  return new Date(isoDate)
    .toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(',', '');
}

export const HistoryRow: React.FC<{ item: HistoryItem; page: number; base: string }> = ({
  item,
  page,
  base,
}) => {
  const styles = useStyles();
  const { tone, title } = shortResult(item);
  return (
    <tr>
      <td className={styles.cell}>{formatDateTime(item.created_at)}</td>
      <td className={mergeClasses(styles.cell, styles.lab)}>
        {item.lab_title}
        <div className={styles.muted}>
          {item.language === 'verilog' ? 'Verilog' : 'SystemVerilog'}
          {item.is_trial && ' · Пробный запуск'}
        </div>
      </td>
      <td className={styles.cell}>
        <span className={mergeClasses(styles.badge, styles[`${tone}Badge`])}>
          {toneIcons[tone]}
          {title}
        </span>
        {item.hardware_verified && <div className={styles.muted}>Проверено на плате</div>}
        {item.error_code && <div className={styles.muted}>{item.error_code}</div>}
      </td>
      <td className={styles.cell}>
        {item.run_state === 'finished' && item.elapsed_seconds > 0 ? (
          `${Math.round(item.elapsed_seconds)} сек`
        ) : (
          <span className={styles.muted}>—</span>
        )}
      </td>
      <td className={styles.cell}>
        <Link
          to={base + '/' + item.id}
          state={{ page, title: item.lab_title }}
          className={mergeClasses(styles.link, styles[`${tone}Link`])}
        >
          Просмотреть полный отчёт
        </Link>
      </td>
    </tr>
  );
};
