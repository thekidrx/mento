// server/__tests__/itemPhotos.test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../app');
const { createDb } = require('../db');

const PLACE = { name: 'MoMA, New York', lat: 40.7616, lng: -73.9775 };

describe('pictures on timeline items', () => {
  let db;
  let agent;
  let base;
  let photosDir;

  beforeEach(async () => {
    photosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-item-photos-'));
    db = createDb(':memory:');
    db.prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)').run(
      'ryan', bcrypt.hashSync('testpass', 4), 'Ryan'
    );
    db.exec(`INSERT INTO photos (file_key, taken_on, caption, created_by)
             VALUES ('a', '2026-01-01', 'Us', 1), ('b', '2026-01-02', NULL, 1), ('c', '2026-01-03', NULL, 1)`);
    agent = request.agent(createApp(db, { photosDir }));
    await agent.post('/api/auth/login').send({ username: 'ryan', password: 'testpass' });
    const list = await agent.post('/api/lists').send({ name: 'Trip' });
    base = `/api/lists/${list.body.id}`;
  });

  afterEach(() => {
    fs.rmSync(photosDir, { recursive: true, force: true });
  });

  const add = (body) => agent.post(`${base}/items`).send({ text: 'Museum', ...body });
  const edit = (item, body) =>
    agent.put(`${base}/items/${item.id}`).send({ text: 'Museum', ...body });
  const ids = (item) => item.photos.map((photo) => photo.id);
  const listed = async () => (await agent.get(base)).body.items;
  const links = () => db.prepare('SELECT COUNT(*) AS n FROM list_item_photos').get().n;

  it('keeps the pictures in the order chosen, with or without a place', async () => {
    const created = await add({ photo_ids: [3, 1] });
    expect(created.status).toBe(201);
    expect(ids(created.body)).toEqual([3, 1]);
    expect(created.body.photos[1]).toMatchObject({
      caption: 'Us', taken_on: '2026-01-01', display_name: 'Ryan',
    });
    expect(created.body.photos[0]).not.toHaveProperty('file_key');
    await add({ place: PLACE });
    expect((await listed()).map(ids)).toEqual([[3, 1], []]);
  });

  it('changes them only when an edit mentions them', async () => {
    const { body: item } = await add({ photo_ids: [1, 2] });
    expect(ids((await edit(item, { text: 'New words' })).body)).toEqual([1, 2]);
    await agent.put(`${base}/items/${item.id}`).send({ checked: true });
    expect(ids((await listed())[0])).toEqual([1, 2]);
    expect(ids((await edit(item, { photo_ids: [2, 3] })).body)).toEqual([2, 3]);
    expect(ids((await edit(item, { photo_ids: [] })).body)).toEqual([]);
  });

  it('counts a picture once and skips one that was deleted meanwhile', async () => {
    expect(ids((await add({ photo_ids: [2, 2, 99, 1] })).body)).toEqual([2, 1]);
  });

  it.each([['text', 'x'], ['a list of text', ['1']], ['nothing', null], ['too many', Array.from({ length: 11 }, (_, i) => i + 1)]])(
    'refuses %s',
    async (_, photoIds) => {
      expect((await add({ photo_ids: photoIds })).status).toBe(400);
      expect(await listed()).toEqual([]);
    }
  );

  it('drops a picture from the timeline when it is deleted in Photos', async () => {
    await add({ photo_ids: [1, 2] });
    expect((await agent.delete('/api/photos/1')).status).toBe(200);
    expect(ids((await listed())[0])).toEqual([2]);
    expect(links()).toBe(1);
  });

  it('keeps the pictures in Photos when items or the plan are deleted', async () => {
    const { body: item } = await add({ photo_ids: [1] });
    const { body: ticked } = await add({ photo_ids: [2] });
    await add({ photo_ids: [3] });
    await agent.delete(`${base}/items/${item.id}`);
    expect(links()).toBe(2);
    await agent.put(`${base}/items/${ticked.id}`).send({ checked: true });
    await agent.post(`${base}/clear-checked`);
    expect(links()).toBe(1);
    await agent.delete(base);
    expect(links()).toBe(0);
    expect((await agent.get('/api/photos')).body).toHaveLength(3);
  });
});
