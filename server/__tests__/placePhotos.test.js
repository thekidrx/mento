// server/__tests__/placePhotos.test.js
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../app');
const { createDb } = require('../db');

const DAY = 24 * 60 * 60 * 1000;
const MOMA = { name: 'MoMA, 11 West 53rd Street, New York', lat: 40.7616, lng: -73.9775 };
const BRIDGE = { name: 'Brooklyn Bridge, New York', lat: 40.7097, lng: -74.0013 };

const page = (title, lat, lon, file, extra = {}) => ({
  title,
  coordinates: [{ lat, lon, globe: 'earth' }],
  pageimage: file,
  thumbnail: { source: `https://thumb.wikimedia.org/x/${file}?utm_source=test` },
  ...extra,
});
const fileInfo = (file, extmetadata, extra = {}) => ({
  title: `File:${file.replace(/_/g, ' ')}`,
  imageinfo: [{
    descriptionurl: `https://commons.wikimedia.org/wiki/File:${file}`,
    extmetadata,
    ...extra,
  }],
});
const CREDIT = {
  Artist: { value: '<a href="https://evil.example">Ann &amp; Bo</a>' },
  LicenseShortName: { value: 'CC BY 2.0' },
};

describe('photos for trip stops', () => {
  let db;
  let agent;
  let calls;
  let wiki;
  let files;
  let reply;
  let clock;
  let base;

  beforeEach(async () => {
    db = createDb(':memory:');
    db.prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)').run(
      'ryan', bcrypt.hashSync('testpass', 4), 'Ryan'
    );
    db.exec(`INSERT INTO photos (file_key, taken_on, caption, created_by)
             VALUES ('a', '2026-01-01', 'Us', 1), ('b', '2026-01-02', NULL, 1)`);
    calls = [];
    clock = 0;
    wiki = {
      redirects: [{ from: 'MoMA', to: 'Museum of Modern Art' }],
      pages: [
        page('Museum of Modern Art', 40.7615, -73.9776, 'MoMa_1.jpg'),
        page('Brooklyn Bridge', 40.7057, -73.9964, 'Bridge.jpg'),
      ],
    };
    files = [fileInfo('MoMa_1.jpg', CREDIT), fileInfo('Bridge.jpg', CREDIT)];
    reply = (url) =>
      new Response(JSON.stringify({
        query: url.hostname.startsWith('commons') ? { pages: files } : wiki,
      }));
    const app = createApp(db, {
      placePhotosFetch: async (address) => {
        const url = new URL(address);
        calls.push(url);
        return reply(url);
      },
      now: () => clock,
    });
    agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'ryan', password: 'testpass' });
    const list = await agent.post('/api/lists').send({ name: 'Secret trip' });
    base = `/api/lists/${list.body.id}`;
  });

  const add = async (body) =>
    (await agent.post(`${base}/items`).send({
      text: 'Private words', on_date: '2027-01-15', at_time: '09:00', ...body,
    })).body;
  const stopPhotos = async () => (await agent.get(`${base}/stop-photos`)).body;

  it('finds a photo by the name of the place, following redirects', async () => {
    const item = await add({ place: MOMA });
    expect(await stopPhotos()).toEqual({
      [item.id]: {
        source: 'wikipedia',
        image_url: 'https://thumb.wikimedia.org/x/MoMa_1.jpg',
        credit: 'Ann & Bo',
        license: 'CC BY 2.0',
        page_url: 'https://commons.wikimedia.org/wiki/File:MoMa_1.jpg',
      },
    });
  });

  it('asks once for the whole trip and sends only place names', async () => {
    await add({ place: MOMA });
    await add({ place: BRIDGE });
    await add({ place: MOMA });
    expect(Object.keys(await stopPhotos())).toHaveLength(3);
    expect(calls).toHaveLength(2);
    expect(calls[0].searchParams.get('titles')).toBe('MoMA|Brooklyn Bridge');
    expect(calls.join(' ')).not.toMatch(/Private|Secret|2027|53rd|40\.7/);
  });

  it('remembers what it found, and what it did not, for 30 days', async () => {
    await add({ place: MOMA });
    await add({ place: { ...MOMA, name: 'Our hotel' } });
    await stopPhotos();
    await stopPhotos();
    expect(calls).toHaveLength(2);
    clock += 30 * DAY + 1;
    await stopPhotos();
    expect(calls).toHaveLength(4);
  });

  it.each([
    ['is too far away', () => { wiki.pages[0].coordinates[0].lat = 41; }],
    ['has no location', () => { delete wiki.pages[0].coordinates; }],
    ['is a list of meanings', () => { wiki.pages[0].pageprops = { disambiguation: '' }; }],
    ['does not exist', () => { wiki.pages[0] = { title: 'Museum of Modern Art', missing: true }; }],
    ['has no free picture', () => { delete wiki.pages[0].thumbnail; }],
    ['has a picture on another site', () => { wiki.pages[0].thumbnail.source = 'https://evil.example/a.jpg'; }],
    ['has a picture that is not secure', () => { wiki.pages[0].thumbnail.source = 'http://thumb.wikimedia.org/a.jpg'; }],
    ['has no licence to credit', () => { files[0] = fileInfo('MoMa_1.jpg', { Artist: CREDIT.Artist }); }],
    ['has a credit page elsewhere', () => { files[0].imageinfo[0].descriptionurl = 'javascript:alert(1)'; }],
    ['is not on Commons', () => { files[0] = { title: 'File:MoMa 1.jpg', missing: true }; }],
  ])('shows nothing when the article %s', async (_, change) => {
    change();
    await add({ place: MOMA });
    expect(await stopPhotos()).toEqual({});
  });

  it('credits Wikimedia Commons when no photographer is named', async () => {
    files[0] = fileInfo('MoMa_1.jpg', { LicenseShortName: { value: 'Public domain' } });
    const item = await add({ place: MOMA });
    expect((await stopPhotos())[item.id]).toMatchObject({
      credit: 'Wikimedia Commons', license: 'Public domain',
    });
  });

  it('still answers when Wikipedia is busy, waits a minute, then tries again', async () => {
    const working = reply;
    reply = () => new Response('You are making too many requests', { status: 429 });
    const wikiItem = await add({ place: MOMA });
    const ownItem = await add({ place: BRIDGE, photo: { id: 1 } });
    const first = await agent.get(`${base}/stop-photos`);
    expect(first.status).toBe(200);
    expect(Object.keys(first.body)).toEqual([String(ownItem.id)]);

    reply = working;
    await stopPhotos();
    expect(calls).toHaveLength(1);
    clock += 60 * 1000 + 1;
    expect(await stopPhotos()).toHaveProperty(String(wikiItem.id));
  });

  it('asks again when the connection stalls', async () => {
    const working = reply;
    let stalls = 2;
    reply = (url) => {
      if (stalls === 0) return working(url);
      stalls -= 1;
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    };
    const item = await add({ place: MOMA });
    expect(await stopPhotos()).toHaveProperty(String(item.id));
    expect(calls).toHaveLength(4);
  });

  it('gives up after three tries', async () => {
    reply = () => {
      throw new TypeError('fetch failed');
    };
    await add({ place: MOMA });
    expect(await stopPhotos()).toEqual({});
    expect(calls).toHaveLength(3);
  });

  it('uses their own photo, or none, without asking Wikipedia', async () => {
    const own = await add({ place: MOMA, photo: { id: 1 } });
    const none = await add({ place: BRIDGE, photo: 'none' });
    expect(own).toMatchObject({ photo_mode: 'own', photo_id: 1 });
    expect(none).toMatchObject({ photo_mode: 'none', photo_id: null });
    expect(await stopPhotos()).toEqual({ [own.id]: { source: 'own', photo_id: 1, caption: 'Us' } });
    expect(calls).toHaveLength(0);
  });

  it('goes back to automatic when their photo was deleted, and can still be edited', async () => {
    const item = await add({ place: MOMA, photo: { id: 1 } });
    db.prepare('DELETE FROM photos WHERE id = 1').run();
    expect((await stopPhotos())[item.id].source).toBe('wikipedia');
    const edited = await agent
      .put(`${base}/items/${item.id}`)
      .send({ text: 'New words', place: MOMA, photo: { id: 1 } });
    expect(edited.status).toBe(200);
  });

  it('ignores items that are not on the map', async () => {
    await add({ place: MOMA, on_date: null, at_time: null });
    await add({});
    expect(await stopPhotos()).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it('changes the choice only when an edit mentions it', async () => {
    const item = await add({ place: MOMA, photo: { id: 2 } });
    const put = async (body) =>
      (await agent.put(`${base}/items/${item.id}`).send({ text: 'X', ...body })).body;
    expect(await put({})).toMatchObject({ photo_mode: 'own', photo_id: 2 });
    expect(await put({ photo: null })).toMatchObject({ photo_mode: null, photo_id: null });
    expect(await put({ photo: 'none' })).toMatchObject({ photo_mode: 'none' });
    expect(await put({ place: null })).toMatchObject({ photo_mode: null, photo_id: null });
  });

  it.each([['all'], [{ id: 99 }], [{ id: '1' }], [{}], [7]])(
    'refuses the photo choice %j',
    async (photo) => {
      const res = await agent.post(`${base}/items`).send({ text: 'X', place: MOMA, photo });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('That photo is not available');
    }
  );

  it('returns 404 for a plan that is gone', async () => {
    expect((await agent.get('/api/lists/999/stop-photos')).status).toBe(404);
  });
});
