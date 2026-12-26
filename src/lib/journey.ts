import { STOPS, type Stop } from "./stops";

export const HOUR = 36e5;
/** The journey lasts 4½ hours. */
export const DURATION = 4.5 * HOUR;
export const LEGS = STOPS.length - 1;
/** Gifts count up over the whole journey and finish on the return to Babylon. */
export const TOTAL_GIFTS = 1013993823;

/** The journey year: this year's, until 8 January (UTC), then next year's. */
export function journeyYear(now: number): number {
  const year = new Date(now).getFullYear();
  return now > Date.UTC(year, 0, 8) ? year + 1 : year;
}

/** January 6, 12:00 AM (midnight) in Spain (UTC+1 in winter). */
export function journeyStart(year: number): number {
  return Date.UTC(year, 0, 5, 23);
}

/** A moment in January of the journey year, in Spanish time. */
export function spain(
  year: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number {
  return Date.UTC(year, 0, day, hour - 1, minute, second);
}

export function formatDuration(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(t / 86400);
  return (
    (d ? d + "d " : "") +
    [(t / 3600) % 24, (t / 60) % 60, t % 60]
      .map((v) => String(Math.floor(v)).padStart(2, "0"))
      .join(":")
  );
}

function stopAt(index: number): Stop {
  const stop = STOPS[index];
  if (!stop) throw new Error(`No stop at index ${index}`);
  return stop;
}

/**
 * Where the Wise Men are. `viewTime` is the (gliding) time the map shows,
 * `target` the tracker's actual clock; they differ briefly after a time change.
 */
export function journeyAt(viewTime: number, target: number, start: number) {
  const end = start + DURATION;
  const now = Math.max(start - 1, Math.min(end, viewTime));
  const x = Math.min(1, Math.max(0, (now - start) / DURATION)) * LEGS;
  const index = Math.min(LEGS - 1, Math.floor(x));
  const p = x - index;
  const from = stopAt(index);
  const to = stopAt(index + 1);
  const before = target < start;
  const done = now >= end;
  const reached = done ? LEGS : index;
  return {
    index,
    before,
    done,
    reached,
    position: [from[1] + (to[1] - from[1]) * p, from[2] + (to[2] - from[2]) * p] as [
      number,
      number,
    ],
    gifts: Math.floor((x / LEGS) * TOTAL_GIFTS),
    lastSeen: stopAt(reached)[0],
    nextStop: before ? stopAt(1)[0] : to[0],
    nextStopIn: ((index + 1 - x) * DURATION) / LEGS,
    countdown: (before ? start : end) - target,
  };
}
