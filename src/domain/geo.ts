/** Entfernung zwischen zwei Koordinaten in Metern (Haversine). */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface Point {
  x: number;
  y: number;
}

/** Single-Linkage-Gruppierung: alles, was (transitiv) naeher als radius
 *  beieinander liegt, landet in einer Gruppe. */
export function clusterByDistance<T>(items: readonly T[], pos: (t: T) => Point, radius: number): T[][] {
  const pts = items.map(pos);
  const used = new Array<boolean>(items.length).fill(false);
  const clusters: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const group: T[] = [items[i]!];
    const queue = [i];
    while (queue.length) {
      const a = pts[queue.pop()!]!;
      for (let j = 0; j < items.length; j++) {
        if (used[j]) continue;
        const b = pts[j]!;
        if (Math.hypot(a.x - b.x, a.y - b.y) < radius) {
          used[j] = true;
          group.push(items[j]!);
          queue.push(j);
        }
      }
    }
    clusters.push(group);
  }
  return clusters;
}
