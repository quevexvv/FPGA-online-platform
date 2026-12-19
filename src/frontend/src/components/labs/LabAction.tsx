import React from 'react';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Link } from 'react-router';
import { LabSummary } from '@/types';
import { labLockReason } from './labLockReason';

const useStyles = makeStyles({
  // Ссылка без подчёркивания
  link: {
    textDecoration: 'none',
    fontSize: '14px',
    fontWeight: '600',
  },
  green: {
    color: tokens.colorBrandForeground1,
  },
  orange: {
    color: tokens.colorStatusWarningForeground1,
  },
  blocked: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    fontSize: '14px',
    fontWeight: '600',
    color: tokens.colorNeutralForeground2,
  },
  reason: {
    fontSize: '12px',
    fontWeight: '400',
  },
});

interface LabActionProps {
  lab: LabSummary;
}

export const LabAction: React.FC<LabActionProps> = ({ lab }) => {
  const styles = useStyles();

  if (lab.is_locked) {
    return (
      <span className={styles.blocked}>
        <span>Заблокировано</span>
        <span className={styles.reason}>{labLockReason(lab.blocked_reason)}</span>
      </span>
    );
  }

  const colorClass = lab.status === 'passed' ? styles.green : styles.orange;

  return (
    <Link to={`/labs/${lab.id}`} className={mergeClasses(styles.link, colorClass)}>
      Открыть задачу&nbsp;→
    </Link>
  );
};
