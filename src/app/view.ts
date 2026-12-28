import type { WindowResult } from '../core/engine';
import { unitKey } from '../core/montage';

export function displayedView(state: { start: number; span: number; win: WindowResult | null }) {
  return state.win ?? { start: state.start, duration: state.span };
}

/** Whether any of a mark lies in the view. A mark without a length counts at the left edge, not at the right. */
export function markInView(mark: { onset: number; duration: number | null }, view: { start: number; duration: number }) {
  const end = view.start + view.duration;
  if (mark.duration !== null && mark.duration > 0) return mark.onset < end && mark.onset + mark.duration > view.start;
  return mark.onset >= view.start && mark.onset < end;
}

/**
 * The finest step of the recorders whose signals share a unit. A filter leaves rounding noise on a flat row, far
 * below one step, and that noise must not set the shared scale. The finest step counts, so that one coarse channel
 * cannot keep the real signals beside it out of the scale.
 */
export function scaleFloor(signals: readonly { unit: string; bitValue: number }[], unit: string): number {
  const steps = signals.filter((c) => unitKey(c.unit) === unitKey(unit)).map((c) => Math.abs(c.bitValue)).filter((step) => step > 0);
  return steps.length ? Math.min(...steps) : 0;
}
