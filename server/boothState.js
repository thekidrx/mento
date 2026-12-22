const crypto = require('crypto');

const SHOTS = 4;
const START_LEAD_MS = 2000;
const COUNTDOWN_MS = 3000;
const SHOT_EVERY_MS = 4500;
const AWAY_AFTER_MS = 10 * 1000;
const DEVELOP_LIMIT_MS = 30 * 1000;
const KEEP_DONE_MS = 10 * 60 * 1000;

class BoothError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function lastFlashAt(round) {
  return round.startAt + COUNTDOWN_MS + (SHOTS - 1) * SHOT_EVERY_MS;
}

// The one booth, held in memory. Nothing runs on a timer: every call first
// brings the booth up to date with the clock.
function createBooth({ now = Date.now, getUsers }) {
  // user id -> { deviceId, lastSeen, entered, ready }
  const people = new Map();
  // { id, startAt, members, shots, doneAt, savedPhotoId }
  let round = null;
  // Why the last round stopped: { code, name, stopped }
  let reason = null;
  // Orders arrivals and stops, which can share a millisecond.
  let sequence = 0;

  const isActive = () => round !== null && round.doneAt === null;

  function stopRound(code, name) {
    round = null;
    sequence += 1;
    reason = { code, name, stopped: sequence };
  }

  function removePerson(userId) {
    people.delete(userId);
    if (isActive() && round.members.includes(userId)) {
      stopRound('left', getUsers().find((user) => user.id === userId).display_name);
    }
  }

  function catchUp() {
    for (const [userId, person] of [...people]) {
      if (now() - person.lastSeen > AWAY_AFTER_MS) removePerson(userId);
    }
    if (isActive() && now() > lastFlashAt(round) + DEVELOP_LIMIT_MS) stopRound('missing');
    if (round && round.doneAt !== null && now() - round.doneAt > KEEP_DONE_MS) round = null;
  }

  function join(userId, deviceId) {
    sequence += 1;
    people.set(userId, { deviceId, lastSeen: now(), entered: sequence, ready: false });
  }

  // The caller's place, taking it if it is free. Only an older device that
  // has been replaced is refused.
  function checkIn(userId, deviceId) {
    catchUp();
    if (!people.has(userId)) join(userId, deviceId);
    const person = people.get(userId);
    if (person.deviceId !== deviceId) {
      throw new BoothError(409, 'The booth is open on another device.');
    }
    person.lastSeen = now();
    return person;
  }

  function phase() {
    if (!round) return 'waiting';
    if (round.doneAt !== null) return 'done';
    return now() < lastFlashAt(round) ? 'posing' : 'developing';
  }

  function view(userId) {
    const me = people.get(userId);
    // Someone who came in afterwards has no use for what happened before.
    const showReason = reason && me && me.entered < reason.stopped;
    return {
      serverNow: now(),
      phase: phase(),
      people: getUsers().map((user) => {
        const person = people.get(user.id);
        return {
          id: user.id,
          name: user.display_name,
          present: Boolean(person),
          ready: Boolean(person && person.ready),
        };
      }),
      reason: showReason ? { code: reason.code, name: reason.name } : null,
      round: round && {
        id: round.id,
        startAt: round.startAt,
        savedPhotoId: round.savedPhotoId,
      },
    };
  }

  function enter(userId, deviceId) {
    catchUp();
    const person = people.get(userId);
    if (person && person.deviceId !== deviceId) removePerson(userId);
    checkIn(userId, deviceId);
    return view(userId);
  }

  function sync(userId, deviceId) {
    checkIn(userId, deviceId);
    return view(userId);
  }

  function setReady(userId, deviceId, ready) {
    const person = checkIn(userId, deviceId);
    if (isActive()) return view(userId);
    person.ready = ready;
    const members = [...people].filter(([, p]) => p.ready).map(([id]) => id);
    if (members.length === 2) {
      for (const p of people.values()) p.ready = false;
      reason = null;
      round = {
        id: crypto.randomBytes(16).toString('hex'),
        startAt: now() + START_LEAD_MS,
        members,
        shots: new Map(),
        doneAt: null,
        savedPhotoId: null,
      };
    }
    return view(userId);
  }

  function leave(userId, deviceId) {
    catchUp();
    const person = people.get(userId);
    if (person && person.deviceId === deviceId) removePerson(userId);
  }

  function findRound(roundId) {
    if (!round || round.id !== roundId) throw new BoothError(404, 'That round is over.');
    return round;
  }

  function addShot(userId, deviceId, roundId, n, buffer) {
    checkIn(userId, deviceId);
    const current = findRound(roundId);
    if (!current.members.includes(userId) || !Number.isInteger(n) || n < 0 || n >= SHOTS) {
      throw new BoothError(404, 'Shot not found');
    }
    const key = `${userId}/${n}`;
    // A repeat is a retry whose first answer got lost.
    if (current.shots.has(key)) return;
    current.shots.set(key, buffer);
    if (current.shots.size === SHOTS * current.members.length) current.doneAt = now();
  }

  function finishedRound(roundId) {
    catchUp();
    const current = findRound(roundId);
    if (current.doneAt === null) throw new BoothError(409, 'The strip is not ready yet.');
    return current;
  }

  function getShot(roundId, userId, n) {
    const shot = finishedRound(roundId).shots.get(`${userId}/${n}`);
    if (!shot) throw new BoothError(404, 'Shot not found');
    return shot;
  }

  return { enter, sync, setReady, leave, addShot, getShot, finishedRound };
}

module.exports = { createBooth, BoothError };
