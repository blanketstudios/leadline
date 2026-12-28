import { expect, it } from 'vitest';
import { displayedView, markInView, scaleFloor } from '../src/app/view';

it('keeps the clock and cursor on the drawn samples while a pan and zoom are pending', () => {
  const win = { start: 10, duration: 30, channels: [], elapsedMs: 1 };
  const state = { start: 20, span: 5, win };
  const view = displayedView(state);
  expect(view.start).toBe(10);
  expect(view.start + view.duration / 2).toBe(25);
  expect(displayedView({ ...state, win: null })).toEqual({ start: 20, duration: 5 });
});

it('counts a mark as in view while any of its length is', () => {
  const view = { start: 10, duration: 10 };
  const at = (onset: number, duration: number | null) => markInView({ onset, duration }, view);
  expect(at(8, 5)).toBe(true);
  expect(at(5, 30)).toBe(true);
  expect(at(19, 5)).toBe(true);
  expect(at(8, 2)).toBe(false);
  expect(at(20, 5)).toBe(false);
  for (const none of [null, 0]) {
    expect(at(10, none)).toBe(true);
    expect(at(9.9, none)).toBe(false);
    expect(at(20, none)).toBe(false);
  }
});

it('keeps the rounding noise of a flat row out of the shared scale', () => {
  // 16 bits over 400 uV. A high-pass at 0.1 Hz leaves noise of about 1e-6 uV on a constant row at 10 kHz.
  const step = 400 / 65535;
  const eeg = { unit: 'uV', bitValue: step };
  expect(scaleFloor([eeg], 'uV')).toBe(step);
  expect(scaleFloor([eeg], 'uV')).toBeGreaterThan(1e-6);
  // A coarse channel beside it must not hide a real signal of a few microvolts.
  expect(scaleFloor([{ unit: '\u00b5V', bitValue: 100 }, eeg], 'uV')).toBe(step);
  expect(scaleFloor([eeg], 'mV')).toBe(0);
  expect(scaleFloor([{ unit: 'uV', bitValue: 0 }], 'uV')).toBe(0);
});
