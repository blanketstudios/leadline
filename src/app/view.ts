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
 * Up to this spread a row counts as flat. A filter leaves rounding noise on a constant value: at most 1.2e-12 of the
 * value for each hertz of the sample rate, measured with every filter setting of the page. It is never more than a
 * quarter of a step of the recorder, so a small real signal stays above it, also after an average reference.
 */
export function flatLimit(signals: readonly { unit: string; sampleRate: number; physicalMin: number; physicalMax: number; bitValue: number }[], unit: string): number {
  const limits = signals
    .filter((c) => unitKey(c.unit) === unitKey(unit))
    .map((c) => Math.min(3e-12 * c.sampleRate * Math.max(Math.abs(c.physicalMin), Math.abs(c.physicalMax)), Math.abs(c.bitValue) / 4));
  return Math.max(0, ...limits);
}
