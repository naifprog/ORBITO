/** Pure 2D helpers used for touch input (rope cutting, tapping). */

export interface Vec { x: number; y: number }

/** Squared distance from point p to segment ab. */
export function distPointSegmentSq(p: Vec, a: Vec, b: Vec): number {
  const abx = b.x - a.x, aby = b.y - a.y;
  const len = abx * abx + aby * aby;
  let t = len === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / len;
  t = Math.max(0, Math.min(1, t));
  const dx = a.x + abx * t - p.x, dy = a.y + aby * t - p.y;
  return dx * dx + dy * dy;
}

function orient(a: Vec, b: Vec, c: Vec): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsIntersect(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  return ((o1 > 0) !== (o2 > 0) && o1 !== 0 && o2 !== 0) && ((o3 > 0) !== (o4 > 0) && o3 !== 0 && o4 !== 0);
}

/** Minimum distance between two segments. */
export function segmentDistance(a: Vec, b: Vec, c: Vec, d: Vec): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.sqrt(Math.min(
    distPointSegmentSq(a, c, d), distPointSegmentSq(b, c, d),
    distPointSegmentSq(c, a, b), distPointSegmentSq(d, a, b),
  ));
}

/**
 * Does the swipe segment (s0 -> s1) cut the rope (anchor -> ball)?
 * `tolerance` widens the touch line beyond the visible rope. The few units nearest
 * to the ball are excluded so that tapping the orb itself is not a cut.
 */
export function swipeCutsRope(s0: Vec, s1: Vec, anchor: Vec, ball: Vec, tolerance: number, ballRadius: number): boolean {
  return swipeRopeDistance(s0, s1, anchor, ball, ballRadius) <= tolerance;
}

/** Distance between the swipe segment and the cuttable part of the rope (Infinity when the rope is too short). */
export function swipeRopeDistance(s0: Vec, s1: Vec, anchor: Vec, ball: Vec, ballRadius: number): number {
  const len = Math.hypot(ball.x - anchor.x, ball.y - anchor.y);
  if (len <= ballRadius) return Infinity;
  const k = (len - ballRadius) / len;
  const end = { x: anchor.x + (ball.x - anchor.x) * k, y: anchor.y + (ball.y - anchor.y) * k };
  return segmentDistance(s0, s1, anchor, end);
}
