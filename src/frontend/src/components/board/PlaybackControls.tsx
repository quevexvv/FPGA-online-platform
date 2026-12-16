import { Button, makeStyles, Select, tokens } from '@fluentui/react-components';
import {
  ArrowClockwise16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Pause16Filled,
  Play16Filled,
} from '@fluentui/react-icons';
import type { BoardPlayback } from '@/hooks/useBoardPlayback';

const useStyles = makeStyles({
  controls: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: '4px 8px',
  },
  group: { display: 'flex', alignItems: 'center', gap: '4px' },
  position: {
    fontSize: '13px',
    fontVariantNumeric: 'tabular-nums',
    color: tokens.colorNeutralForeground2,
    whiteSpace: 'nowrap',
  },
});

export function PlaybackControls({ playback }: { playback: BoardPlayback }) {
  const styles = useStyles();
  const { count, index, select, playing, toggle, delay, setDelay } = playback;
  if (count < 2) return null;
  const last = index === count - 1;
  const label = playing ? 'Пауза' : last ? 'Повторить с начала' : 'Воспроизвести';
  return (
    <div role="group" aria-label="Воспроизведение на макете" className={styles.controls}>
      <div className={styles.group}>
        <Button
          size="small"
          appearance="subtle"
          icon={<ChevronLeft16Regular />}
          aria-label="Предыдущий кадр"
          title="Предыдущий кадр"
          disabled={index === 0}
          onClick={() => select(index - 1)}
        />
        <Button
          size="small"
          appearance="primary"
          icon={playing ? <Pause16Filled /> : last ? <ArrowClockwise16Regular /> : <Play16Filled />}
          aria-label={label}
          title={label}
          onClick={toggle}
        />
        <Button
          size="small"
          appearance="subtle"
          icon={<ChevronRight16Regular />}
          aria-label="Следующий кадр"
          title="Следующий кадр"
          disabled={last}
          onClick={() => select(index + 1)}
        />
      </div>
      <span className={styles.position}>
        {index + 1} из {count}
      </span>
      <Select
        size="small"
        aria-label="Время показа одного кадра"
        title="Время показа одного кадра"
        value={String(delay)}
        onChange={(_, data) => setDelay(Number(data.value))}
      >
        <option value="500">0,5 с/кадр</option>
        <option value="1000">1 с/кадр</option>
        <option value="2000">2 с/кадр</option>
      </Select>
    </div>
  );
}
