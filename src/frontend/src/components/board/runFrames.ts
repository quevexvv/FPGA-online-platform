import type { RunSample } from '@/api/runSamples';
import type { RunTest } from '@/types';
import { boardStateFromTest, parseHex, type BoardState } from './boardLayout.ts';

export interface Reading {
  din: number;
  dout: number;
  expected: null;
  mask: null;
}

export function reading(sample: RunSample): Reading {
  return { din: parseHex(sample.din), dout: parseHex(sample.dout), expected: null, mask: null };
}

export interface RunFrame {
  state: Reading | BoardState;
  sample?: RunSample;
  test?: RunTest;
  row: number;
}

// Снимок привязываем к конкретному открытому вектору. Только его последний такт
// имеет эталон из отчёта. Отдельные тесты без снимков остаются доступными.
export function runFrames(tests: RunTest[], samples: RunSample[]) {
  const frames: RunFrame[] = [];
  const checkpoints: number[] = [];
  const byVector = new Map(tests.map((test, row) => [test.vector_index, row]));
  let conflict = false;
  for (const sample of samples) {
    const row = byVector.get(sample.vector_index) ?? -1;
    const test = tests[row];
    if (test && test.steps === sample.step) {
      const state = boardStateFromTest(test);
      if (state.din !== parseHex(sample.din) || state.dout !== parseHex(sample.dout)) {
        conflict = true;
        continue;
      }
      checkpoints[row] = frames.length;
      frames.push({ state, sample, test, row });
    } else {
      frames.push({ state: reading(sample), sample, row });
    }
  }

  // При пропуске финального снимка берём измеренное значение из tests.
  // Не создаём фиктивных номеров seq и не вставляем в результат эталон.
  for (const [row, test] of tests.entries()) {
    if (checkpoints[row] !== undefined) continue;
    const next = samples.length
      ? frames.findIndex(
          (f) => (f.sample?.vector_index ?? f.test?.vector_index ?? -1) > test.vector_index,
        )
      : -1;
    const frame = { state: boardStateFromTest(test), test, row };
    if (next < 0) frames.push(frame);
    else frames.splice(next, 0, frame);
  }
  frames.forEach((frame, i) => {
    if (frame.test) checkpoints[frame.row] = i;
  });
  return { frames, checkpoints, conflict };
}

// Пока только протокол ЛР2 сообщает о неполной записи из пяти измерений.
export function missingLab2Samples(samples: RunSample[]) {
  const present = new Set(samples.map((sample) => sample.seq));
  return [1, 2, 3, 4, 5].filter((n) => !present.has(n)).join(', ');
}
