import { describe, it, expect } from 'vitest';
import {
  START,
  curveBetween,
  groupStops,
  isSamePlace,
  isTooSlow,
  linePrefix,
  pictureMs,
  playback,
  routeLine,
  travelMs,
  tripStops,
} from '../pages/tripLogic';

const item = (id, on_date, at_time, lng = null, lat = null) => ({
  id, on_date, at_time, text: `Item ${id}`,
  place_name: lat === null ? null : `Place ${id}`, place_lat: lat, place_lng: lng,
});

describe('tripStops', () => {
  it('numbers timed items that have a place, in time order', () => {
    const stops = tripStops([
      item(1, '2027-01-16', '10:00', -73.97, 40.76),
      item(2, '2027-01-15', '09:00', -74.0, 40.7),
      item(3, '2027-01-15', '12:00'),
      item(4, null, null, -73.9, 40.8),
      item(5, '2027-01-15', '13:00', 0, 0),
    ]);
    expect(stops.map((s) => [s.number, s.id, s.lngLat])).toEqual([
      [1, 2, [-74.0, 40.7]],
      [2, 5, [0, 0]],
      [3, 1, [-73.97, 40.76]],
    ]);
  });

  it('takes the short way across the date line', () => {
    const stops = tripStops([
      item(1, '2027-01-15', '09:00', 139.7, 35.7),
      item(2, '2027-01-16', '09:00', -118.2, 34.1),
      item(3, '2027-01-17', '09:00', 151.2, -33.9),
    ]);
    expect(stops.map((s) => Math.round(s.lngLat[0]))).toEqual([140, 242, 151]);
  });
});

describe('curves', () => {
  const a = [-74.0, 40.7];
  const b = [-73.9, 40.8];

  it('starts and ends exactly on the stops and bends between them', () => {
    const line = curveBetween(a, b);
    expect(line[0]).toEqual(a);
    expect(line[line.length - 1]).toEqual(b);
    const [x, y] = line[Math.floor(line.length / 2)];
    expect(Math.hypot(x + 73.95, y - 40.75)).toBeGreaterThan(0.001);
  });

  it('does not travel between identical places', () => {
    expect(isSamePlace(a, [...a])).toBe(true);
    expect(isSamePlace(a, b)).toBe(false);
    expect(curveBetween(a, a)).toEqual([a, a]);
  });

  it('never leaves the map near the poles', () => {
    for (const [, lat] of curveBetween([0, 84], [170, 84])) {
      expect(Math.abs(lat)).toBeLessThanOrEqual(85);
    }
  });

  it('joins every leg into one line', () => {
    const stops = [a, b, [-73.8, 40.7]].map((lngLat) => ({ lngLat }));
    const line = routeLine(stops);
    expect(line[0]).toEqual(a);
    expect(line[line.length - 1]).toEqual([-73.8, 40.7]);
  });

  it('cuts a line part-way', () => {
    const line = [[0, 0], [1, 0], [2, 0]];
    expect(linePrefix(line, 0)).toEqual([[0, 0], [0, 0]]);
    expect(linePrefix(line, 0.75)).toEqual([[0, 0], [1, 0], [1.5, 0]]);
    expect(linePrefix(line, 1)).toEqual(line);
  });

  it('takes longer over longer trips, within limits', () => {
    const near = travelMs([0, 0], [0.001, 0]);
    const far = travelMs([0, 0], [100, 0]);
    expect(near).toBeGreaterThanOrEqual(1500);
    expect(far).toBeGreaterThan(near);
    expect(far).toBeLessThanOrEqual(5000);
  });
});

describe('groupStops', () => {
  it('gives stops at the same place one marker', () => {
    const stops = [[0, 0], [1, 1], [0, 0]].map((lngLat, i) => ({ number: i + 1, lngLat }));
    expect(groupStops(stops).map((g) => g.indexes)).toEqual([[0, 2], [1]]);
  });
});

describe('at a stop', () => {
  it('gives each picture its time once it is on screen', () => {
    expect(pictureMs(0, false)).toBe(4000);
    expect(pictureMs(1, true)).toBe(4200);
    expect(pictureMs(3, true)).toBe(2700);
  });

  it('waits for a picture that is still loading, but not forever', () => {
    expect(pictureMs(1, false)).toBe(10000);
    expect(pictureMs(3, false)).toBe(10000);
  });

  it('notices when the map cannot keep up', () => {
    expect(isTooSlow(60, 1000)).toBe(false);
    expect(isTooSlow(20, 1500)).toBe(true);
    expect(isTooSlow(0, 1500)).toBe(true);
    expect(isTooSlow(0, 0)).toBe(false);
  });
});

describe('playback', () => {
  const run = (actions, state = START, count = 3) =>
    actions.reduce((s, action) => playback(s, { count, ...action }), state);
  const PLAY = { type: 'play' };
  const PAUSE = { type: 'pause' };
  const NEXT = { type: 'next' };
  const BACK = { type: 'back' };

  it('plays every stop, then finishes on the whole trip', () => {
    const states = [PLAY, NEXT, NEXT, NEXT].map((_, i, all) => run(all.slice(0, i + 1)));
    expect(states.map((s) => [s.index, s.playing, s.finished])).toEqual([
      [0, true, false],
      [1, true, false],
      [2, true, false],
      [-1, false, true],
    ]);
  });

  it('starts again after finishing', () => {
    expect(run([PLAY], { index: -1, playing: false, finished: true })).toEqual({
      index: 0, playing: true, finished: false,
    });
  });

  it('pauses on the same stop and carries on from it', () => {
    const paused = run([PLAY, NEXT, PAUSE]);
    expect(paused).toMatchObject({ index: 1, playing: false });
    expect(run([PLAY], paused)).toMatchObject({ index: 1, playing: true });
  });

  it('starts again when played while paused on the last stop', () => {
    expect(run([PLAY], { index: 2, playing: false, finished: false }).index).toBe(0);
  });

  it('steps by hand without starting to play', () => {
    expect(run([NEXT, NEXT, BACK])).toMatchObject({ index: 0, playing: false });
    expect(run([NEXT, BACK])).toMatchObject({ index: -1 });
    expect(run([BACK])).toMatchObject({ index: -1 });
  });

  it('jumps to a stop', () => {
    expect(run([{ type: 'jump', index: 2 }])).toMatchObject({ index: 2, playing: false });
  });
});
