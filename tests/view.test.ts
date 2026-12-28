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

it('floors the shared scale at one digital step of the recorder, so filter noise on a flat row cannot set it', () => {
  // A 16-bit channel with a 400 uV physical range: one digital step is about 0.006 uV.
  const step = 400 / 65535;
  const signals = [{ unit: 'uV', bitValue: step }];
  const floor = scaleFloor(signals, 'uV');
  expect(floor).toBeCloseTo(step, 12);
  // The rounding noise a 0.1 Hz high-pass leaves on a constant row sampled at 10 kHz measures about 1e-6 uV.
  // It must stay below the floor, or the flat row would be scaled to the noise and drawn as a band of fuzz.
  expect(1e-6).toBeLessThan(floor);
  // A real signal of a few digital steps passes the floor.
  expect(4 * step).toBeGreaterThan(floor);
  // Signals of other units do not count, and an empty group floors at zero.
  expect(scaleFloor(signals, 'mV')).toBe(0);
  expect(scaleFloor([], 'uV')).toBe(0);
  // The coarsest step among the signals that share the unit wins.
  expect(scaleFloor([{ unit: 'uV', bitValue: 0.001 }, { unit: 'uV', bitValue: 0.01 }], 'uV')).toBeCloseTo(0.01, 12);
  // A zero or negative step is ignored rather than poisoning the floor.
  expect(scaleFloor([{ unit: 'uV', bitValue: 0 }], 'uV')).toBe(0);
});
