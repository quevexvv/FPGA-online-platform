import { useEffect, useRef, useState } from 'react';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { ArrowDownload20Regular } from '@fluentui/react-icons';
import { getSubmissionSource } from '@/api/submissions';
import { describeApiError } from '@/api/errorMessages';
import type { SubmissionDetail } from '@/types';

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px 16px',
    padding: '8px 16px',
    borderBottom: '1px solid ' + tokens.colorNeutralStroke2,
  },
  name: { fontWeight: tokens.fontWeightSemibold, marginRight: 'auto' },
  error: { color: tokens.colorStatusDangerForeground1, fontSize: '13px' },
});

export function SourceDownload({ submission }: { submission: SubmissionDetail }) {
  const styles = useStyles();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  const ext = submission.language === 'systemverilog' ? 'sv' : 'v';
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const download = async () => {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const file = await getSubmissionSource(submission.id);
      if (!active.current) return;
      const link = document.createElement('a');
      const url = URL.createObjectURL(file);
      try {
        link.href = url;
        link.download = 'submission-' + submission.id + '.' + ext;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (err) {
      if (active.current) setError(describeApiError(err, 'Не удалось скачать код'));
    } finally {
      if (active.current) setPending(false);
    }
  };
  return (
    <div className={styles.bar}>
      <span className={styles.name}>student_top.{ext}</span>
      {error && (
        <span role="alert" className={styles.error}>
          {error}
        </span>
      )}
      <Button
        icon={<ArrowDownload20Regular />}
        appearance="subtle"
        disabled={pending}
        onClick={download}
      >
        {pending ? 'Загрузка…' : 'Скачать код'}
      </Button>
    </div>
  );
}
