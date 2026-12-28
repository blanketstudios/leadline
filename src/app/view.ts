import type { WindowResult } from '../core/engine';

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
 * One digital step of the recorder in physical units, for the signals that share a unit: the coarsest step among
 * them. A row whose whole spread stays below this cannot show anything the recorder could represent, so it must
 * not set the shared scale. A filter leaves rounding noise on a flat row that is far below one step, and scaling
 * the row to that noise would draw the flat row as a band of fuzz instead of a line.
 */
export function scaleFloor(signals: readonly { unit: string; bitValue: number }[], unit: string): number {
  let floor = 0;
  for (const c of signals) {
    if (c.unit !== unit || !(Math.abs(c.bitValue) > 0)) continue;
    floor = Math.max(floor, Math.abs(c.bitValue));
  }
  return floor;
}
