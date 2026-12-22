const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../app');
const { createDb } = require('../db');

const jpeg = (text) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(text)]);
const strip = () => ({
  image: jpeg('strip').toString('base64'),
  thumb: jpeg('thumb').toString('base64'),
  taken_on: '2026-12-21',
});

let app;
let clock;
let photosDir;
let ryan;
let sam;

async function loginAgent(username) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ username, password: 'testpass' });
  return agent;
}

beforeEach(async () => {
  const db = createDb(':memory:');
  const hash = bcrypt.hashSync('testpass', 4);
  const insert = db.prepare(
    'INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)'
  );
  insert.run('ryan', hash, 'Ryan');
  insert.run('sam', hash, 'Sam');
  photosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-booth-'));
  clock = Date.parse('2026-12-21T20:00:00Z');
  app = createApp(db, { photosDir, now: () => clock });
  [ryan, sam] = await Promise.all([loginAgent('ryan'), loginAgent('sam')]);
});

afterEach(() => fs.rmSync(photosDir, { recursive: true, force: true }));

async function startRound() {
  await ryan.post('/api/booth/enter').send({ deviceId: 'r' });
  await sam.post('/api/booth/enter').send({ deviceId: 's' });
  await ryan.post('/api/booth/ready').send({ deviceId: 'r', ready: true });
  const res = await sam.post('/api/booth/ready').send({ deviceId: 's', ready: true });
  return res.body.round;
}

const send = (agent, deviceId, round, n, image) =>
  agent.post(`/api/booth/rounds/${round.id}/shots/${n}`).send({ deviceId, image });

async function finishRound() {
  const round = await startRound();
  for (let n = 0; n < 4; n++) {
    await send(ryan, 'r', round, n, jpeg(`ryan${n}`).toString('base64'));
    await send(sam, 's', round, n, jpeg(`sam${n}`).toString('base64'));
  }
  return round;
}

it('needs a login', async () => {
  expect((await request(app).post('/api/booth/enter').send({ deviceId: 'x' })).status).toBe(401);
});

it('needs a device id', async () => {
  expect((await ryan.post('/api/booth/enter').send({})).status).toBe(400);
  expect((await ryan.post('/api/booth/sync').send({ deviceId: 'x'.repeat(101) })).status).toBe(400);
});

it('runs a full round and serves the shots only at the end', async () => {
  const round = await startRound();
  const first = await send(ryan, 'r', round, 0, jpeg('ryan0').toString('base64'));
  expect(first.status).toBe(200);
  expect((await sam.get(`/api/booth/rounds/${round.id}/shots/1/0`)).status).toBe(409);

  for (let n = 0; n < 4; n++) {
    await send(ryan, 'r', round, n, jpeg(`ryan${n}`).toString('base64'));
    await send(sam, 's', round, n, jpeg(`sam${n}`).toString('base64'));
  }
  const state = await sam.post('/api/booth/sync').send({ deviceId: 's' });
  expect(state.body).toMatchObject({ phase: 'done', serverNow: clock });

  const shot = await sam.get(`/api/booth/rounds/${round.id}/shots/1/2`);
  expect(shot.status).toBe(200);
  expect(shot.headers['content-type']).toBe('image/jpeg');
  expect(shot.headers['cache-control']).toBe('no-store');
  expect(shot.body.equals(jpeg('ryan2'))).toBe(true);
  // Nothing is stored unless someone saves.
  expect(fs.readdirSync(photosDir)).toEqual([]);
});

it('refuses shots that are not JPEGs or are too large', async () => {
  const round = await startRound();
  expect((await send(ryan, 'r', round, 0, 'hello')).status).toBe(400);
  const big = Buffer.alloc(600 * 1024 + 1);
  jpeg('').copy(big);
  expect((await send(ryan, 'r', round, 0, big.toString('base64'))).status).toBe(413);
});

it('refuses a device that has been replaced', async () => {
  await ryan.post('/api/booth/enter').send({ deviceId: 'r' });
  await ryan.post('/api/booth/enter').send({ deviceId: 'r2' });
  expect((await ryan.post('/api/booth/sync').send({ deviceId: 'r' })).status).toBe(409);
});

it('saves a finished strip once, however many times it is asked', async () => {
  const round = await finishRound();
  const url = `/api/booth/rounds/${round.id}/save`;
  const [a, b] = await Promise.all([ryan.post(url).send(strip()), sam.post(url).send(strip())]);
  expect([a.status, b.status]).toEqual([200, 200]);
  expect(a.body.id).toBe(b.body.id);
  expect(a.body).toMatchObject({ caption: 'Photo booth', taken_on: '2026-12-21' });
  expect(a.body).not.toHaveProperty('file_key');
  expect((await ryan.get('/api/photos')).body).toHaveLength(1);

  const state = await sam.post('/api/booth/sync').send({ deviceId: 's' });
  expect(state.body.round.savedPhotoId).toBe(a.body.id);
});

it('will not save an unfinished round, a bad picture or a bad date', async () => {
  const early = await startRound();
  expect((await ryan.post(`/api/booth/rounds/${early.id}/save`).send(strip())).status).toBe(409);
  const round = await finishRound();
  const url = `/api/booth/rounds/${round.id}/save`;
  expect((await ryan.post(url).send({ ...strip(), image: 'x' })).status).toBe(400);
  expect((await ryan.post(url).send({ ...strip(), taken_on: 'soon' })).status).toBe(400);
  expect((await ryan.post('/api/booth/rounds/nope/save').send(strip())).status).toBe(404);
});
