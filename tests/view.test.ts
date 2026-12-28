import { expect, it } from 'vitest';
import { displayedView, flatLimit, markInView } from '../src/app/view';
import { applyChain, designChain } from '../src/core/dsp/iir';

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

it('counts a filtered constant row as flat and a signal below one step as a signal', () => {
  const spread = (value: number, fs: number, highpass: number) => {
    const { stages } = designChain({ highpass, lowpass: 0, notch: 0, order: 2, notchQ: 30 }, fs);
    const y = applyChain(stages, new Float64Array(fs * 10).fill(value));
    return y.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  };
  for (const sampleRate of [256, 2000, 20000]) {
    const eeg = { unit: 'uV', sampleRate, physicalMin: -400, physicalMax: 400, bitValue: 800 / 65535 };
    for (const highpass of [0.1, 1]) expect(spread(399.9, sampleRate, highpass), `${sampleRate} Hz`).toBeLessThan(flatLimit([eeg], 'uV'));
    // One of three electrodes moves by one step of 16 bits: the average reference leaves a third of a step.
    expect(800 / 65535 / 3).toBeGreaterThan(100 * flatLimit([eeg], 'uV'));
  }
  // A coarse channel with the same unit does not hide a signal of a few microvolts.
  expect(flatLimit([{ unit: '\u00b5V', sampleRate: 512, physicalMin: -3.2e6, physicalMax: 3.2e6, bitValue: 6.4e6 / 65535 }], 'uV')).toBeLessThan(0.01);
  // A narrow range far from zero: a third of a step still counts.
  const narrow = { unit: 'uV', sampleRate: 20000, physicalMin: 999, physicalMax: 1000, bitValue: 1 / 65535 };
  expect(narrow.bitValue / 3).toBeGreaterThan(flatLimit([narrow], 'uV'));
  expect(flatLimit([], 'uV')).toBe(0);
});
