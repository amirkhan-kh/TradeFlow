/**
 * Open-path stop order. Haversine only — an LLM never chooses the sequence.
 * Depot, when present, is the start and is not itself a stop.
 */

export interface Point {
  id: number;
  lat: number;
  lng: number;
}

export interface Depot {
  lat: number;
  lng: number;
}

const EARTH_KM = 6371;

function rad(deg: number) {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Kilometres along depot → stops, or along the stops alone when there is no depot. No return leg. */
export function pathKm(order: Point[], depot: Depot | null): number {
  if (order.length === 0) return 0;
  let km = depot ? haversineKm(depot, order[0]) : 0;
  for (let i = 1; i < order.length; i++) km += haversineKm(order[i - 1], order[i]);
  return km;
}

function nearestNeighbor(stops: Point[], first: Point | null, depot: Depot | null): Point[] {
  const left = new Map(stops.map((s) => [s.id, s]));
  const order: Point[] = [];
  let cur: { lat: number; lng: number } | null = depot;

  if (first) {
    order.push(first);
    left.delete(first.id);
    cur = first;
  }

  while (left.size) {
    let best: Point | null = null;
    let bestD = Infinity;
    for (const s of left.values()) {
      const d = cur ? haversineKm(cur, s) : 0;
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && (best == null || s.id < best.id))) {
        best = s;
        bestD = d;
      }
    }
    if (!best) break;
    order.push(best);
    left.delete(best.id);
    cur = best;
  }
  return order;
}

function reverseSegment(order: Point[], i: number, j: number): Point[] {
  const next = order.slice();
  while (i < j) {
    const tmp = next[i];
    next[i] = next[j];
    next[j] = tmp;
    i += 1;
    j -= 1;
  }
  return next;
}

function twoOpt(order: Point[], depot: Depot | null): Point[] {
  const n = order.length;
  if (n < 3) return order.slice();
  let best = order.slice();
  let bestKm = pathKm(best, depot);
  let improved = true;
  let guard = 0;
  while (improved && guard < 30) {
    improved = false;
    guard += 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const next = reverseSegment(best, i, j);
        const km = pathKm(next, depot);
        if (km + 1e-6 < bestKm) {
          best = next;
          bestKm = km;
          improved = true;
        }
      }
    }
  }
  return best;
}

/**
 * Shorter open path than a blind visit order.
 * With a depot, nearest-neighbor starts there.
 * Without a depot, every stop is tried as the start when there are at most 16;
 * above that, the current first stop stays the start so a long list stays fast.
 */
export function optimizeOrder(stops: Point[], depot: Depot | null, currentFirstId?: number): Point[] {
  if (stops.length < 2) return stops.slice();

  if (depot) return twoOpt(nearestNeighbor(stops, null, depot), depot);

  const first = stops.find((s) => s.id === currentFirstId) ?? stops[0];
  const starts = stops.length <= 16 ? stops : [first];
  let best = stops.slice();
  let bestKm = pathKm(best, null);
  for (const start of starts) {
    const route = twoOpt(nearestNeighbor(stops, start, null), null);
    const km = pathKm(route, null);
    if (km + 1e-6 < bestKm) {
      best = route;
      bestKm = km;
    }
  }
  return best;
}
