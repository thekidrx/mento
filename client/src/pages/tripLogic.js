import { groupByDay, splitTimeline } from './timelineLogic';

// Points are [longitude, latitude], the order the map library uses.
const CURVE_STEPS = 48;
const CURVE_BEND = 0.16;
// The flat map stretches without end towards the poles, so it stops here.
const MAX_LAT = 85;
// About a metre: the same search result is always this close to itself.
const SAME_PLACE = 0.00001;

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function isSamePlace(a, b) {
  return distance(a, b) < SAME_PLACE;
}

// The timed items that have a place, numbered in time order. A longitude is
// moved a full turn when that is the shorter way, so Tokyo to Los Angeles
// crosses the Pacific instead of the whole map.
export function tripStops(items) {
  const { timed } = splitTimeline(items);
  const placed = groupByDay(timed)
    .flatMap((day) => day.items)
    .filter((item) => item.place_name);
  let previousLng = null;
  return placed.map((item, index) => {
    let lng = item.place_lng;
    if (previousLng !== null) lng += Math.round((previousLng - lng) / 360) * 360;
    previousLng = lng;
    return { ...item, number: index + 1, lngLat: [lng, item.place_lat] };
  });
}

export function curveBetween(from, to) {
  if (isSamePlace(from, to)) return [from, to];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const control = [
    (from[0] + to[0]) / 2 - dy * CURVE_BEND * 2,
    (from[1] + to[1]) / 2 + dx * CURVE_BEND * 2,
  ];
  const line = [from];
  for (let step = 1; step < CURVE_STEPS; step += 1) {
    const t = step / CURVE_STEPS;
    const at = (axis) =>
      (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * control[axis] + t ** 2 * to[axis];
    line.push([at(0), Math.max(-MAX_LAT, Math.min(MAX_LAT, at(1)))]);
  }
  line.push(to);
  return line;
}

export function routeLine(stops) {
  return stops
    .slice(1)
    .flatMap((stop, i) => curveBetween(stops[i].lngLat, stop.lngLat));
}

// The first part of a line, ending exactly `fraction` of the way through its
// points. Always at least two points, which is the least a map line can have.
export function linePrefix(line, fraction) {
  if (fraction >= 1) return line;
  const position = Math.max(0, fraction) * (line.length - 1);
  const whole = Math.floor(position);
  const part = position - whole;
  const [a, b] = [line[whole], line[whole + 1]];
  const tip = [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
  return [...line.slice(0, whole + 1), tip];
}

// 1.5 seconds for a walk, up to 5 for a flight across the world.
export function travelMs(from, to) {
  const scale = Math.log10(1 + distance(from, to) * 100) / 4;
  return Math.round(1500 + 3500 * Math.min(1, scale));
}

// How long to stay at a stop, or on each of its pictures, in milliseconds.
// A picture's time starts once it is fully on screen, so a slow connection or
// phone does not use it up. One that takes too long to arrive is passed over.
export function pictureMs(count, onScreen) {
  if (count === 0) return 4000;
  if (!onScreen) return 10000;
  return count === 1 ? 4200 : 2700;
}

// Whether the map is drawing too slowly for the circling to look smooth.
export function isTooSlow(framesDrawn, elapsedMs) {
  return elapsedMs > 0 && (framesDrawn * 1000) / elapsedMs < 15;
}

export function groupStops(stops) {
  const groups = [];
  stops.forEach((stop, index) => {
    const group = groups.find((g) => isSamePlace(g.lngLat, stop.lngLat));
    if (group) group.indexes.push(index);
    else groups.push({ lngLat: stop.lngLat, indexes: [index] });
  });
  return groups;
}

// Index -1 shows the whole trip.
export const START = { index: -1, playing: false, finished: false };

export function playback(state, action) {
  const last = action.count - 1;
  switch (action.type) {
    case 'play': {
      const index = state.index === -1 || state.index >= last ? 0 : state.index;
      return { index, playing: true, finished: false };
    }
    case 'pause':
      return { ...state, playing: false };
    case 'next':
      if (state.index >= last) return { index: -1, playing: false, finished: true };
      return { ...state, index: state.index + 1, finished: false };
    case 'back':
      return { ...state, index: Math.max(-1, state.index - 1), finished: false };
    case 'jump':
      return { ...state, index: action.index, finished: false };
    default:
      return state;
  }
}
