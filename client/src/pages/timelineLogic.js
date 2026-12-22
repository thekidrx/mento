import { toDateKey } from '../components/monthGridLogic';
import { MONTH_NAMES, formatLongDate } from './photosLogic';

// Dates ("2027-01-15") and times ("13:00") are plain text with no time zone.
// Written this way, sorting them as text also sorts them by time.
const sortKey = (item) => `${item.on_date} ${item.at_time}`;

export function formatTime(time) {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

const thisYear = (dateKey, now) => dateKey.startsWith(`${now.getFullYear()}-`);

export function formatDay(dateKey, now = new Date()) {
  const label = formatLongDate(dateKey);
  return thisYear(dateKey, now) ? label.slice(0, label.lastIndexOf(',')) : label;
}

export function dateRangeLabel(first, last, now = new Date()) {
  if (!first) return '';
  const [firstYear, firstMonth, firstDay] = first.split('-').map(Number);
  const [lastYear, lastMonth, lastDay] = last.split('-').map(Number);
  const short = (month, day) => `${MONTH_NAMES[month - 1].slice(0, 3)} ${day}`;
  const start = short(firstMonth, firstDay);
  if (firstYear !== lastYear) {
    return `${start}, ${firstYear} – ${short(lastMonth, lastDay)}, ${lastYear}`;
  }
  const year = thisYear(first, now) ? '' : `, ${firstYear}`;
  if (first === last) return `${start}${year}`;
  const end = firstMonth === lastMonth ? lastDay : short(lastMonth, lastDay);
  return `${start} – ${end}${year}`;
}

export function splitTimeline(items) {
  return {
    timed: items.filter((item) => item.on_date),
    anytime: items.filter((item) => !item.on_date),
  };
}

export function groupByDay(timed) {
  const sorted = [...timed].sort(
    (a, b) => sortKey(a).localeCompare(sortKey(b)) || a.id - b.id
  );
  const days = [];
  for (const item of sorted) {
    let day = days[days.length - 1];
    if (!day || day.date !== item.on_date) {
      day = { date: item.on_date, items: [] };
      days.push(day);
    }
    day.items.push(item);
  }
  return days;
}

// Now: the latest time today that has come, unless ticked off already.
// Next: the earliest unticked time still to come, on any day.
// Items at the same time share the highlight, so both are sets of ids.
export function findNowAndNext(timed, now = new Date()) {
  const today = toDateKey(now);
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const current = `${today} ${clock}`;

  const started = timed.filter((item) => item.on_date === today && sortKey(item) <= current);
  const nowKey = started.map(sortKey).sort().pop();
  const upcoming = timed.filter((item) => !item.checked_at && sortKey(item) > current);
  const nextKey = upcoming.map(sortKey).sort()[0];

  const openAt = (key) =>
    new Set(timed.filter((i) => !i.checked_at && sortKey(i) === key).map((i) => i.id));
  return { nowIds: openAt(nowKey), nextIds: openAt(nextKey) };
}

export const MAX_ITEM_PICTURES = 10; // the server allows no more

// Splits newly picked files into those an item still has room for and the
// number that did not fit.
export function addPictures(current, files) {
  const kept = files.slice(0, Math.max(0, MAX_ITEM_PICTURES - current.length));
  return { kept, left: files.length - kept.length };
}
