import { describe, expect, it } from "vitest";
import {
  central,
  DURATION,
  journeyAt,
  journeyStart,
  journeyYear,
  LEGS,
  TOTAL_GIFTS,
} from "@/lib/journey";

describe("journey", () => {
  it("starts on January 6 at 6:00 PM Central (January 7, 00:00 UTC)", () => {
    expect(journeyStart(2027)).toBe(Date.UTC(2027, 0, 7));
    expect(central(2027, 6, 18, 0, 0)).toBe(journeyStart(2027));
  });

  it("lasts 7 hours", () => {
    expect(DURATION).toBe(7 * 60 * 60 * 1000);
  });

  it("moves on to next year's journey after January 8 (UTC)", () => {
    expect(journeyYear(Date.UTC(2027, 0, 7, 23))).toBe(2027);
    expect(journeyYear(Date.UTC(2027, 0, 8, 1))).toBe(2028);
    expect(journeyYear(Date.UTC(2026, 11, 26, 1))).toBe(2027);
  });

  it("waits in Babylon before the start with no gifts delivered", () => {
    const start = journeyStart(2027);
    const j = journeyAt(start - 60000, start - 60000, start);
    expect(j.before).toBe(true);
    expect(j.done).toBe(false);
    expect(j.gifts).toBe(0);
    expect(j.lastSeen).toBe("Babylon, Iraq");
    expect(j.nextStop).toBe("Bilbao, Spain");
    expect(j.position).toEqual([32.54, 44.42]);
  });

  it("is back in Babylon with every gift delivered at the end", () => {
    const start = journeyStart(2027);
    const end = start + DURATION;
    const j = journeyAt(end, end, start);
    expect(j.done).toBe(true);
    expect(j.reached).toBe(LEGS);
    expect(j.gifts).toBe(TOTAL_GIFTS);
    expect(j.gifts).toBe(1013993823);
    expect(j.lastSeen).toBe("Babylon, Iraq");
    expect(j.position).toEqual([32.54, 44.42]);
  });

  it("is under way halfway through", () => {
    const start = journeyStart(2027);
    const mid = start + DURATION / 2;
    const j = journeyAt(mid, mid, start);
    expect(j.before).toBe(false);
    expect(j.done).toBe(false);
    expect(j.reached).toBe(38);
  });
});
