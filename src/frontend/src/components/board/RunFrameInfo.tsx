import { Button, makeStyles, tokens } from '@fluentui/react-components';
import type { TestPlayback } from '@/hooks/useTestPlayback';

const useStyles = makeStyles({
  line: { fontSize: '13px', color: tokens.colorNeutralForeground2, margin: 0, textAlign: 'center' },
  warning: { fontSize: '13px', color: tokens.colorStatusWarningForeground1, margin: 0 },
});

export function RunFrameInfo({ view }: { view: TestPlayback }) {
  const styles = useStyles();
  const { frame, live, missing, conflict, error, retry, hasSamples } = view;
  const sample = frame?.sample;
  const time = sample?.elapsed_us;
  return (
    <>
      {sample ? (
        <p className={styles.line}>
          {live ? 'Измерение' : 'Снимок'} №{sample.seq} · Тест {sample.vector_index + 1}
          {sample.step === 0 ? ' · Сброс' : ' · Такт ' + sample.step}
          {!frame.test && !live && ' · Без оценки'}
          {time != null &&
            ' · ' + (time / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' мс'}
        </p>
      ) : hasSamples && frame?.test ? (
        <p className={styles.line}>По результату теста {frame.test.vector_index + 1}</p>
      ) : null}
      {missing && <p className={styles.warning}>Нет снимков № {missing}</p>}
      {conflict && (
        <p className={styles.warning}>Снимок расходится с отчётом. Показан результат теста.</p>
      )}
      {error && (
        <div className={styles.warning}>
          {error}{' '}
          <Button size="small" onClick={retry}>
            Повторить загрузку снимков
          </Button>
        </div>
      )}
    </>
  );
}
