/**
 * The arithmetic behind press-and-hold reordering, kept free of React so it can be tested.
 * Rows are measured in points; `heightOf(i)` is row i's height plus the gap after it.
 */

/** Rows a picked-up row may move between: the run of neighbours sharing its group (date). */
export function groupRange(groups: (string | null)[], index: number): { lo: number; hi: number } {
  const group = groups[index];
  let lo = index;
  let hi = index;
  while (lo > 0 && groups[lo - 1] === group) lo--;
  while (hi < groups.length - 1 && groups[hi + 1] === group) hi++;
  return { lo, hi };
}

/**
 * Which slot a row dragged `offset` points from slot `from` is over. It passes a neighbour once
 * it's more than halfway across it, and never leaves [lo, hi].
 */
export function slotFor(
  offset: number,
  from: number,
  lo: number,
  hi: number,
  heightOf: (i: number) => number,
): number {
  let to = from;
  let acc = 0;
  if (offset > 0) {
    for (let i = from + 1; i <= hi; i++) {
      const h = heightOf(i);
      if (offset > acc + h / 2) {
        to = i;
        acc += h;
      } else break;
    }
  } else {
    for (let i = from - 1; i >= lo; i--) {
      const h = heightOf(i);
      if (-offset > acc + h / 2) {
        to = i;
        acc += h;
      } else break;
    }
  }
  return to;
}

/** How far (points) the floating row must travel to sit in slot `to`, less any auto-scroll. */
export function settleOffset(
  from: number,
  to: number,
  heightOf: (i: number) => number,
  scrolled = 0,
): number {
  let target = scrolled ? -scrolled : 0;
  if (to > from) for (let i = from + 1; i <= to; i++) target += heightOf(i);
  else for (let i = from - 1; i >= to; i--) target -= heightOf(i);
  return target;
}

/**
 * Auto-scroll speed (points per frame) for a finger at screen y over a list spanning
 * [top, top + height]: zero away from the edges, ramping up to `max` at the very edge.
 */
export function autoScrollSpeed(
  fingerY: number,
  top: number,
  height: number,
  edge: number,
  max: number,
): number {
  const fromTop = fingerY - top;
  const fromBottom = top + height - fingerY;
  if (fromTop < edge) return -max * Math.min(1, (edge - fromTop) / edge);
  if (fromBottom < edge) return max * Math.min(1, (edge - fromBottom) / edge);
  return 0;
}
