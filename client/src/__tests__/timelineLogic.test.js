import { describe, it, expect } from 'vitest';
import {
  addPictures,
  dateRangeLabel,
  findNowAndNext,
  formatDay,
  formatTime,
  groupByDay,
  splitTimeline,
} from '../pages/timelineLogic';

const item = (id, on_date, at_time, checked_at = null) => ({ id, on_date, at_time, checked_at });
const at = (day, hour, minute = 0) => new Date(2027, 0, day, hour, minute);

const TRIP = [
  item(1, '2027-01-15', '09:00'),
  item(2, '2027-01-15', '11:30'),
  item(3, '2027-01-15', '13:00'),
  item(4, '2027-01-16', '10:00'),
];

function highlights(items, now) {
  const { nowIds, nextIds } = findNowAndNext(items, now);
  return { now: [...nowIds], next: [...nextIds] };
}

describe('formatTime', () => {
  it.each([
    ['00:05', '12:05 AM'],
    ['09:00', '9:00 AM'],
    ['12:00', '12:00 PM'],
    ['13:00', '1:00 PM'],
    ['23:59', '11:59 PM'],
  ])('%s → %s', (time, label) => {
    expect(formatTime(time)).toBe(label);
  });
});

describe('formatDay', () => {
  it('names the weekday, and the year only when it is not this year', () => {
    expect(formatDay('2027-01-15', at(1, 9))).toBe('Friday, January 15');
    expect(formatDay('2028-01-15', at(1, 9))).toBe('Saturday, January 15, 2028');
  });
});

describe('dateRangeLabel', () => {
  const now = at(1, 9);
  it.each([
    [null, null, ''],
    ['2027-01-15', '2027-01-15', 'Jan 15'],
    ['2027-01-15', '2027-01-17', 'Jan 15 – 17'],
    ['2027-01-30', '2027-02-02', 'Jan 30 – Feb 2'],
    ['2028-01-15', '2028-01-17', 'Jan 15 – 17, 2028'],
    ['2026-12-30', '2027-01-02', 'Dec 30, 2026 – Jan 2, 2027'],
  ])('%s to %s → "%s"', (first, last, label) => {
    expect(dateRangeLabel(first, last, now)).toBe(label);
  });
});

describe('splitTimeline and groupByDay', () => {
  it('separates items with no time', () => {
    const { timed, anytime } = splitTimeline([...TRIP, item(9, null, null)]);
    expect(timed.map((i) => i.id)).toEqual([1, 2, 3, 4]);
    expect(anytime.map((i) => i.id)).toEqual([9]);
  });

  it('groups by day in time order whatever order items arrive in', () => {
    const days = groupByDay([TRIP[3], TRIP[2], TRIP[0], TRIP[1]]);
    expect(days.map((d) => [d.date, d.items.map((i) => i.id)])).toEqual([
      ['2027-01-15', [1, 2, 3]],
      ['2027-01-16', [4]],
    ]);
  });

  it('returns no days for no items', () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe('findNowAndNext', () => {
  it.each([
    ['before the trip', at(10, 8), [], [1]],
    ['on the exact minute', at(15, 9), [1], [2]],
    ['during the day', at(15, 11, 45), [2], [3]],
    ['last thing of the day', at(15, 23, 59), [3], [4]],
    ['just after midnight', at(16, 0), [], [4]],
    ['after the trip', at(17, 9), [], []],
  ])('%s', (_, now, nowIds, nextIds) => {
    expect(highlights(TRIP, now)).toEqual({ now: nowIds, next: nextIds });
  });

  it('shares a highlight between items at the same time', () => {
    const items = [...TRIP, item(5, '2027-01-15', '11:30'), item(6, '2027-01-15', '13:00')];
    expect(highlights(items, at(15, 12))).toEqual({ now: [2, 5], next: [3, 6] });
  });

  it('drops Now once it is ticked, without going back to an earlier item', () => {
    const items = [TRIP[0], item(2, '2027-01-15', '11:30', '2027-01-15 16:40:00'), TRIP[2]];
    expect(highlights(items, at(15, 12))).toEqual({ now: [], next: [3] });
  });

  it('skips a ticked item when choosing Next', () => {
    const items = [TRIP[0], item(2, '2027-01-15', '11:30', '2027-01-15 16:40:00'), TRIP[2]];
    expect(highlights(items, at(15, 10))).toEqual({ now: [1], next: [3] });
  });
});

describe('addPictures', () => {
  it('stops at ten pictures for one item', () => {
    expect(addPictures([1, 2], ['a', 'b'])).toEqual({ kept: ['a', 'b'], left: 0 });
    expect(addPictures(Array(9).fill(1), ['a', 'b', 'c'])).toEqual({ kept: ['a'], left: 2 });
    expect(addPictures(Array(10).fill(1), ['a'])).toEqual({ kept: [], left: 1 });
  });
});
