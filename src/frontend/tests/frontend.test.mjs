import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mismatchedLeds } from '../src/components/board/boardLayout.ts';
import { missingLab2Samples, runFrames } from '../src/components/board/runFrames.ts';
import {
  getBookingBounds,
  getTomskToday,
  toDateKey,
  tomskDayWindow,
} from '../src/components/booking/bookingTime.ts';
import { sourceProblem } from '../src/components/workspace/sourceValidation.ts';
import { readDeadline, toLocalInput } from '../src/teacher/time.ts';

function replay(result) {
  const fixture = new URL('../../fpga/examples/lab2/replay-' + result + '.json', import.meta.url);
  return JSON.parse(readFileSync(fixture, 'utf8'));
}

test('Lab 2 replay preserves intermediate readings and three graded checkpoints', () => {
  const { tests, samples } = replay('passed');
  const { frames, checkpoints, conflict } = runFrames(tests, samples.items);
  assert.deepEqual(
    frames.map(({ state }) => state.dout),
    [1, 2, 4, 8, 4],
  );
  assert.deepEqual(checkpoints, [0, 3, 4]);
  assert.equal(conflict, false);
  assert.equal(frames[1].state.expected, null);
  assert.equal(frames[2].state.mask, null);
});

test('Lab 2 replay preserves an actual zero output when LEDs should be on', () => {
  const { tests, samples } = replay('mismatch');
  const { frames, checkpoints } = runFrames(tests, samples.items);
  assert.ok(frames.every(({ state }) => state.dout === 0));
  assert.equal(mismatchedLeds(frames[checkpoints[0]].state).length, 1);
});

test('Missing readings fall back to graded tests and conflicting readings are flagged', () => {
  const { tests, samples } = replay('mismatch');
  const partial = samples.items.slice(0, 1);
  assert.equal(missingLab2Samples(partial), '2, 3, 4, 5');
  const { frames, checkpoints } = runFrames(tests, partial);
  assert.deepEqual(checkpoints, [0, 1, 2]);
  assert.ok(frames.slice(1).every((frame) => !frame.sample && frame.state.dout === 0));

  const conflict = runFrames(tests, [{ ...partial[0], dout: '0x00001' }]);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.frames[0].state.dout, 0);
});

test('Source validation uses UTF-8 bytes and rejects invalid text', () => {
  assert.equal(sourceProblem('я'.repeat(32768)), null);
  assert.match(sourceProblem('я'.repeat(32769)), /65 536/);
  assert.equal(sourceProblem('// 😀'), null);
  assert.match(sourceProblem(' \n'), /Введите код/);
  assert.match(sourceProblem('a\0b'), /нулевой символ/);
  assert.match(sourceProblem('a\ud800b'), /Unicode/);
});

test('Tomsk booking days and deadlines change at Tomsk midnight', () => {
  const { starts_at, ends_at } = tomskDayWindow('2026-12-17');
  assert.equal(starts_at, '2026-12-16T17:00:00.000Z');
  assert.equal(ends_at, '2026-12-17T17:00:00.000Z');
  assert.equal(toDateKey(getTomskToday(Date.parse(starts_at) - 1)), '2026-12-16');
  assert.equal(toDateKey(getTomskToday(Date.parse(starts_at))), '2026-12-17');
  assert.equal(readDeadline('2026-12-17T00:00', null), starts_at);
  assert.equal(toLocalInput(ends_at), '2026-12-18T00:00');
  const existingDeadline = '2026-12-16T17:00:42Z';
  assert.equal(readDeadline(toLocalInput(existingDeadline), existingDeadline), existingDeadline);
  assert.throws(() => readDeadline('2026-02-29T00:00', null), /Проверьте срок/);
});

test('Booking must fit after rounding the start up to a whole minute', () => {
  const slot = { starts_at: '2026-12-16T16:54:01Z', ends_at: '2026-12-16T17:00:00Z' };
  const expectedStart = Date.parse('2026-12-16T16:55:00Z');
  assert.deepEqual(getBookingBounds(slot, 5), { earliest: expectedStart, latest: expectedStart });
  assert.equal(getBookingBounds(slot, 6), null);
});
