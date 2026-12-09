import { MultiPolygonCoordinates, Position } from '../models/source-data.model';

/** Distance from point p to the segment a–b, in the units of the coordinates. */
function distanceToSegment(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Ramer–Douglas–Peucker: keeps the points that move the line by more than `tolerance`.
 * Iterative, so very long rings do not overflow the call stack. First and last points are kept.
 */
export function simplifyLine(points: Position[], tolerance: number): Position[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length) {
    const [start, end] = stack.pop()!;
    let maxDistance = 0;
    let farthest = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = distanceToSegment(points[i], points[start], points[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        farthest = i;
      }
    }
    if (maxDistance > tolerance) {
      keep[farthest] = 1;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Simplifies every ring. A ring that collapses below 4 points (a closed triangle) is dropped,
 * and so is a polygon whose outer ring collapses: it is smaller than the tolerance.
 */
export function simplifyMultiPolygon(
  coordinates: MultiPolygonCoordinates,
  tolerance: number
): MultiPolygonCoordinates {
  return coordinates
    .map(polygon => polygon.map(ring => simplifyLine(ring, tolerance)))
    .filter(polygon => polygon[0]?.length >= 4)
    .map(polygon => polygon.filter(ring => ring.length >= 4));
}
