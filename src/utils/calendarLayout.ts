import { timeToMinutes } from './time';

export interface LaidOut<T> {
  item: T;
  lane: number;
  lanes: number;
  top: number; // minutes from grid start
  height: number; // minutes
}

/**
 * Places time-ranged items into side-by-side lanes so overlapping
 * appointments are all visible (none are hidden or overwritten).
 */
export function layoutDay<T extends { start_time: string; end_time: string }>(items: T[], gridStart: string): LaidOut<T>[] {
  const g = timeToMinutes(gridStart);
  const sorted = items
    .map((item) => ({ item, s: timeToMinutes(item.start_time), e: timeToMinutes(item.end_time) }))
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out: LaidOut<T>[] = [];
  let cluster: { item: T; s: number; e: number; lane: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) out.push({ item: c.item, lane: c.lane, lanes, top: c.s - g, height: Math.max(15, c.e - c.s) });
    cluster = [];
  };
  for (const x of sorted) {
    if (cluster.length && x.s >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    const used = new Set(cluster.filter((c) => c.e > x.s).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ ...x, lane });
    clusterEnd = Math.max(clusterEnd, x.e);
  }
  if (cluster.length) flush();
  return out;
}
