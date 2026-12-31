import { useEffect, useMemo, useRef, useState } from 'react';
import { runFrames, missingLab2Samples } from '@/components/board/runFrames';
import type { RunStatus, RunTest } from '@/types';
import { useRunSamples } from './useRunSamples';
import { useBoardPlayback } from './useBoardPlayback';

const noTests: RunTest[] = [];

// Плата выдаёт несколько состояний за один опрос. Показываем каждое хотя бы 120 мс.
// При открытии старого отчёта автоматического воспроизведения нет.
function useLivePosition(run: RunStatus | null, count: number) {
  const id = run?.run_id;
  const active = run?.state === 'running' || run?.state === 'queued';
  const watched = useRef<string | null>(null);
  const [cursor, setCursor] = useState<{ id: string; index: number } | null>(null);
  const index = cursor && cursor.id === id ? cursor.index : -1;
  useEffect(() => {
    if (!id) {
      watched.current = null;
      return;
    }
    if (active) watched.current = id;
    if (watched.current !== id || !count || index >= count) return;
    const timer = window.setTimeout(() => setCursor({ id, index: index + 1 }), index < 0 ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [active, id, index, count]);

  const visible = active && count ? Math.max(0, Math.min(index, count - 1)) : index;
  return {
    liveIndex: visible >= 0 && visible < count ? visible : null,
    played: count > 0 && index >= count,
  };
}

export function useTestPlayback(run: RunStatus | null, groupId?: string) {
  const samples = useRunSamples(run, groupId);
  const tests = run?.state === 'finished' ? run.tests : noTests;
  const { frames, checkpoints, conflict } = useMemo(
    () => runFrames(tests, samples.items),
    [tests, samples.items],
  );
  const { liveIndex, played } = useLivePosition(run, samples.items.length);
  const live = liveIndex !== null;
  // Если снимки загрузились позже итогов, сохраняем тест, который уже выбрал читатель.
  const [picked, setPicked] = useState<{ runId: string; row: number } | null>(null);
  const selected = picked && picked.runId === run?.run_id ? picked.row : -1;
  const firstFailed = tests.findIndex((test) => !test.match);
  const source = JSON.stringify([groupId, run?.run_id, tests.length, samples.items.length]);
  // После живого прогона оставляем на экране последний кадр либо первую ошибку.
  const initial =
    checkpoints[selected] ?? checkpoints[firstFailed] ?? (played ? frames.length - 1 : 0);
  const playback = useBoardPlayback(frames.length, initial, source);
  const sample = live ? samples.items[liveIndex] : null;
  const frame = sample
    ? frames.find((item) => item.sample === sample)
    : run?.state === 'finished'
      ? frames[playback.index]
      : undefined;
  const missing = samples.incomplete ? missingLab2Samples(samples.items) : '';

  return {
    tests,
    frame,
    live,
    playback,
    selectTest: (row: number) => {
      if (run?.run_id) setPicked({ runId: run.run_id, row });
      playback.select(checkpoints[row]);
    },
    missing,
    conflict,
    error: samples.error,
    retry: samples.retry,
    hasSamples: samples.items.length > 0,
  };
}

export type TestPlayback = ReturnType<typeof useTestPlayback>;
