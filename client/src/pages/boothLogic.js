import { MONTH_NAMES } from './photosLogic';

// The timings match server/boothState.js, which decides when a round starts.
export const SHOTS = 4;
export const SHOT_RATIO = 4 / 3;
const COUNTDOWN_MS = 3000;
const SHOT_EVERY_MS = 4500;
const LATE_MS = 1000;

// How far the server's clock is ahead of this device's. The quickest
// request leaves the least room for error, so it decides.
export function bestOffset(samples) {
  let best = null;
  for (const { sentAt, receivedAt, serverNow } of samples) {
    const took = receivedAt - sentAt;
    if (!best || took < best.took) {
      best = { took, offset: serverNow - (sentAt + receivedAt) / 2 };
    }
  }
  return best ? best.offset : 0;
}

export function flashTime(startAt, shot) {
  return startAt + COUNTDOWN_MS + shot * SHOT_EVERY_MS;
}

// The next shot to be taken (SHOTS when all are done) and the number to
// show, or null in the rests between countdowns.
export function countdownAt(startAt, now) {
  let shot = 0;
  while (shot < SHOTS && now >= flashTime(startAt, shot)) shot += 1;
  if (shot === SHOTS) return { shot, number: null };
  const left = flashTime(startAt, shot) - now;
  return { shot, number: left <= COUNTDOWN_MS ? Math.ceil(left / 1000) : null };
}

// Too late to take this shot and call it the same moment.
export function missedFlash(startAt, shot, now) {
  return now > flashTime(startAt, shot) + LATE_MS;
}

// The largest centred area with the given shape.
export function cropTo(width, height, ratio) {
  const cropWidth = Math.min(width, height * ratio);
  const cropHeight = Math.min(height, width / ratio);
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}

// Where everything sits on the finished strip, in its own pixels.
export function stripLayout() {
  const edge = 32;
  const gap = 16;
  const footer = 140;
  const cell = { width: 584, height: 438 };
  const cells = [];
  for (let shot = 0; shot < SHOTS; shot++) {
    for (let column = 0; column < 2; column++) {
      cells.push({
        column,
        shot,
        x: edge + column * (cell.width + gap),
        y: edge + shot * (cell.height + gap),
        ...cell,
      });
    }
  }
  const footerY = edge + SHOTS * (cell.height + gap);
  return { width: 2 * edge + 2 * cell.width + gap, height: footerY + footer, cells, footerY };
}

export function stripDate(date) {
  return `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}
