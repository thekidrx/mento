const { createBooth } = require('../boothState');

const USERS = [
  { id: 1, display_name: 'Ryan' },
  { id: 2, display_name: 'Sam' },
];
const LAST_FLASH = 2000 + 3000 + 3 * 4500;

let clock;
let booth;

beforeEach(() => {
  clock = 1_000_000;
  booth = createBooth({ now: () => clock, getUsers: () => USERS });
});

function startRound() {
  booth.enter(1, 'r1');
  booth.enter(2, 's1');
  booth.setReady(1, 'r1', true);
  return booth.setReady(2, 's1', true).round;
}

function syncBoth() {
  booth.sync(1, 'r1');
  return booth.sync(2, 's1');
}

// Moves time on while both devices keep checking in.
function passTime(ms) {
  for (let left = ms; left > 0; left -= 1000) {
    clock += Math.min(1000, left);
    syncBoth();
  }
}

function addAll(round, user, device, count = 4) {
  for (let n = 0; n < count; n++) {
    booth.addShot(user, device, round.id, n, Buffer.from(`${user}-${n}`));
  }
}

function finishRound() {
  const round = startRound();
  passTime(LAST_FLASH);
  addAll(round, 1, 'r1');
  addAll(round, 2, 's1');
  return round;
}

describe('waiting', () => {
  it('shows who is here and who is ready', () => {
    booth.enter(1, 'r1');
    const state = booth.setReady(1, 'r1', true);
    expect(state.phase).toBe('waiting');
    expect(state.round).toBeNull();
    expect(state.people).toEqual([
      { id: 1, name: 'Ryan', present: true, ready: true },
      { id: 2, name: 'Sam', present: false, ready: false },
    ]);
  });

  it('lets ready be undone, so no round starts', () => {
    booth.enter(1, 'r1');
    booth.enter(2, 's1');
    booth.setReady(1, 'r1', true);
    booth.setReady(1, 'r1', false);
    expect(booth.setReady(2, 's1', true).phase).toBe('waiting');
  });

  it('starts two seconds after both are ready', () => {
    const round = startRound();
    expect(round.startAt).toBe(clock + 2000);
    expect(booth.sync(1, 'r1')).toMatchObject({ phase: 'posing', round: { id: round.id } });
  });

  it('counts someone as gone after ten seconds, and lets them check back in', () => {
    booth.enter(1, 'r1');
    booth.enter(2, 's1');
    booth.setReady(1, 'r1', true);
    clock += 10_001;
    expect(booth.sync(2, 's1').people[0]).toMatchObject({ present: false, ready: false });
    expect(booth.sync(1, 'r1').people[0]).toMatchObject({ present: true, ready: false });
  });

  it('gives the place to the newest device and refuses the older one', () => {
    booth.enter(1, 'r1');
    booth.enter(1, 'r2');
    expect(() => booth.sync(1, 'r1')).toThrow(expect.objectContaining({ status: 409 }));
    // The older device closing must not remove the newer one.
    booth.leave(1, 'r1');
    expect(booth.sync(1, 'r2').people[0].present).toBe(true);
  });
});

describe('a round', () => {
  it('moves from posing to developing at the last flash, then done', () => {
    const round = startRound();
    passTime(LAST_FLASH - 1);
    expect(syncBoth().phase).toBe('posing');
    clock += 1;
    expect(syncBoth().phase).toBe('developing');
    addAll(round, 1, 'r1');
    addAll(round, 2, 's1', 3);
    expect(syncBoth().phase).toBe('developing');
    booth.addShot(2, 's1', round.id, 3, Buffer.from('2-3'));
    expect(syncBoth().phase).toBe('done');
  });

  it('hides every shot until all eight are in', () => {
    const round = startRound();
    passTime(LAST_FLASH);
    addAll(round, 1, 'r1');
    expect(() => booth.getShot(round.id, 1, 0)).toThrow(expect.objectContaining({ status: 409 }));
    addAll(round, 2, 's1');
    expect(booth.getShot(round.id, 1, 0).toString()).toBe('1-0');
    expect(booth.getShot(round.id, 2, 3).toString()).toBe('2-3');
  });

  it('keeps the first picture when a shot is sent again', () => {
    const round = finishRound();
    booth.addShot(1, 'r1', round.id, 0, Buffer.from('changed'));
    expect(booth.getShot(round.id, 1, 0).toString()).toBe('1-0');
  });

  it('refuses unknown rounds and shot numbers', () => {
    const round = startRound();
    const missing = expect.objectContaining({ status: 404 });
    expect(() => booth.addShot(1, 'r1', 'nope', 0, Buffer.from('x'))).toThrow(missing);
    expect(() => booth.addShot(1, 'r1', round.id, 4, Buffer.from('x'))).toThrow(missing);
    expect(() => booth.addShot(1, 'r1', round.id, NaN, Buffer.from('x'))).toThrow(missing);
    expect(() => booth.getShot('nope', 1, 0)).toThrow(missing);
  });

  it('stops when someone leaves, and says who', () => {
    const round = startRound();
    booth.leave(2, 's1');
    const state = booth.sync(1, 'r1');
    expect(state).toMatchObject({ phase: 'waiting', round: null });
    expect(state.reason).toEqual({ code: 'left', name: 'Sam' });
    expect(state.people[0].ready).toBe(false);
    expect(() => booth.addShot(1, 'r1', round.id, 0, Buffer.from('x'))).toThrow(
      expect.objectContaining({ status: 404 })
    );
    // Someone arriving afterwards is not told about it.
    expect(booth.enter(2, 's2').reason).toBeNull();
  });

  it('stops when someone goes quiet', () => {
    startRound();
    for (let i = 0; i < 11; i++) {
      clock += 1000;
      booth.sync(1, 'r1');
    }
    expect(booth.sync(1, 'r1').reason).toEqual({ code: 'left', name: 'Sam' });
  });

  it('stops when someone switches device', () => {
    startRound();
    booth.enter(2, 's2');
    expect(booth.sync(1, 'r1').phase).toBe('waiting');
  });

  it('gives up 30 seconds after the last flash', () => {
    const round = startRound();
    passTime(LAST_FLASH);
    addAll(round, 1, 'r1');
    passTime(30_000);
    expect(syncBoth().phase).toBe('developing');
    clock += 1;
    expect(syncBoth()).toMatchObject({ phase: 'waiting', reason: { code: 'missing' } });
  });

  it('keeps a finished strip when someone leaves, for ten minutes', () => {
    const round = finishRound();
    booth.leave(2, 's1');
    expect(booth.sync(1, 'r1')).toMatchObject({ phase: 'done', reason: null });
    expect(booth.getShot(round.id, 2, 0)).toBeTruthy();
    clock += 10 * 60 * 1000 + 1;
    expect(booth.enter(1, 'r1').round).toBeNull();
    expect(() => booth.getShot(round.id, 2, 0)).toThrow(expect.objectContaining({ status: 404 }));
  });

  it('needs both to be ready again for another', () => {
    const first = finishRound();
    expect(booth.setReady(1, 'r1', true).round.id).toBe(first.id);
    const next = booth.setReady(2, 's1', true);
    expect(next.phase).toBe('posing');
    expect(next.round.id).not.toBe(first.id);
  });
});
