import { useMemo } from 'react';
import { boardStateFromExample, type ExpectedState } from '@/components/board/boardLayout';
import { useBoardPlayback } from './useBoardPlayback';
import type { LabKind, OpenExample } from '@/types';

// Открытый префикс из src/fpga/docs/lab2-samples.md. Как и supports_samples на сервере,
// проверяем тип схемы, индексы и все поля векторов. Название работы может меняться.
const lab2 = [
  { reset: true, din: 0, steps: 0, output: 1 },
  { reset: false, din: 0, steps: 3, output: 8 },
  { reset: false, din: 1, steps: 1, output: 4 },
];

function exampleFrames(kind: LabKind, examples: OpenExample[]) {
  const states = examples.map(boardStateFromExample);
  const runningLed =
    kind === 'sequential' &&
    lab2.every(
      (v, i) =>
        examples[i]?.vector_index === i &&
        examples[i].reset_before === v.reset &&
        examples[i].steps === v.steps &&
        states[i].mask === 0x3ffff &&
        states[i].din === v.din &&
        states[i].expected === v.output,
    );
  const frames: { row: number; step: number; state: ExpectedState }[] = [];
  const checkpoints = examples.map((example, row) => {
    const state = states[row];
    // Ещё два эталонных шага относятся только к предпросмотру задания ЛР2.
    if (runningLed && row === 1) {
      frames.push({ row, step: 1, state: { ...state, expected: 2 } });
      frames.push({ row, step: 2, state: { ...state, expected: 4 } });
    }
    frames.push({ row, step: example.steps, state });
    return frames.length - 1;
  });
  return { frames, checkpoints };
}

export function useExamplePlayback(kind: LabKind, examples: OpenExample[]) {
  const { frames, checkpoints } = useMemo(() => exampleFrames(kind, examples), [kind, examples]);
  const playback = useBoardPlayback(frames.length);
  const frame = frames[playback.index];
  return {
    examples,
    playback,
    frame,
    selectRow: (row: number) => playback.select(checkpoints[row]),
  };
}

export type ExampleSelection = ReturnType<typeof useExamplePlayback>;
