import { describe, expect, it } from 'vitest';
import {
  SHOTS,
  bestOffset,
  countdownAt,
  cropTo,
  flashTime,
  missedFlash,
  stripDate,
  stripLayout,
} from '../pages/boothLogic';

describe('bestOffset', () => {
  it('is zero before anything is known', () => {
    expect(bestOffset([])).toBe(0);
  });

  it('trusts the quickest request', () => {
    // Quick: sent 1000, back 1100, server said 6050 -> 5000 ahead.
    const quick = { sentAt: 1000, receivedAt: 1100, serverNow: 6050 };
    const slow = { sentAt: 2000, receivedAt: 4000, serverNow: 9000 };
    expect(bestOffset([slow, quick])).toBe(5000);
  });
});

describe('the countdown', () => {
  const start = 10_000;

  it('flashes every 4.5 seconds, the first after 3', () => {
    expect([0, 1, 2, 3].map((n) => flashTime(start, n))).toEqual([13_000, 17_500, 22_000, 26_500]);
  });

  it('counts 3, 2, 1 before each flash and rests in between', () => {
    expect(countdownAt(start, 9_999)).toEqual({ shot: 0, number: null });
    expect(countdownAt(start, 10_000)).toEqual({ shot: 0, number: 3 });
    expect(countdownAt(start, 11_000)).toEqual({ shot: 0, number: 2 });
    expect(countdownAt(start, 12_999)).toEqual({ shot: 0, number: 1 });
    expect(countdownAt(start, 13_000)).toEqual({ shot: 1, number: null });
    expect(countdownAt(start, 14_500)).toEqual({ shot: 1, number: 3 });
  });

  it('has nothing left after the last flash', () => {
    expect(countdownAt(start, 26_500)).toEqual({ shot: SHOTS, number: null });
  });

  it('allows a second of lateness and no more', () => {
    expect(missedFlash(start, 0, 14_000)).toBe(false);
    expect(missedFlash(start, 0, 14_001)).toBe(true);
  });
});

describe('cropTo', () => {
  it('trims the sides of a wide picture', () => {
    expect(cropTo(1600, 900, 4 / 3)).toEqual({ x: 200, y: 0, width: 1200, height: 900 });
  });

  it('trims top and bottom of a tall picture', () => {
    expect(cropTo(900, 1600, 4 / 3)).toEqual({ x: 0, y: 462.5, width: 900, height: 675 });
  });
});

describe('stripLayout', () => {
  it('has two columns of four that stay inside the strip', () => {
    const { width, height, cells, footerY } = stripLayout();
    expect(Math.max(width, height)).toBeLessThanOrEqual(2000);
    expect(cells).toHaveLength(8);
    expect(cells[0]).toMatchObject({ column: 0, shot: 0 });
    for (const cell of cells) {
      expect(cell.width / cell.height).toBeCloseTo(4 / 3, 2);
      expect(cell.x + cell.width).toBeLessThan(width);
      expect(cell.y + cell.height).toBeLessThan(footerY);
    }
    expect(footerY).toBeLessThan(height);
  });
});

it('writes the date out for the strip', () => {
  expect(stripDate(new Date(2026, 11, 21))).toBe('December 21, 2026');
});
