// server/__tests__/places.test.js
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../app');
const { createDb } = require('../db');

const MOMA = {
  properties: {
    name: 'MoMA', housenumber: '11', street: 'West 53rd Street',
    city: 'New York', state: 'NY', country: 'United States',
  },
  geometry: { type: 'Point', coordinates: [-73.9774992, 40.7616124] },
};
const ADDRESS = {
  properties: { housenumber: '350', street: '5th Avenue', city: 'New York', country: 'United States' },
  geometry: { type: 'Point', coordinates: [-73.985, 40.748] },
};

const answer = (body, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

describe('place search', () => {
  let calls;
  let reply;
  let clock;
  let agent;
  let app;

  beforeEach(async () => {
    const db = createDb(':memory:');
    db.prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)').run(
      'ryan', bcrypt.hashSync('testpass', 4), 'Ryan'
    );
    calls = [];
    clock = 0;
    reply = () => answer({ features: [MOMA, ADDRESS] });
    app = createApp(db, {
      placesFetch: async (url, options) => {
        calls.push({ url: new URL(url), options });
        return reply();
      },
      now: () => clock,
    });
    agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'ryan', password: 'testpass' });
  });

  const find = (q) => agent.get('/api/places').query({ q });

  it('returns names, addresses and coordinates', async () => {
    const res = await find(' moma ');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { name: 'MoMA', detail: '11 West 53rd Street, New York, NY, United States', lat: 40.7616124, lng: -73.9774992 },
      { name: '350 5th Avenue', detail: 'New York, United States', lat: 40.748, lng: -73.985 },
    ]);
  });

  it('sends only the search words to the outside service', async () => {
    await find('moma & more');
    expect(calls).toHaveLength(1);
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      q: 'moma & more', limit: '5', lang: 'en',
    });
    expect(JSON.stringify(calls[0].options.headers)).not.toMatch(/ryan|cookie/i);
  });

  it('remembers an answer for an hour, ignoring case', async () => {
    await find('MoMA');
    await find('moma');
    expect(calls).toHaveLength(1);
    clock += 60 * 60 * 1000 + 1;
    await find('moma');
    expect(calls).toHaveLength(2);
  });

  it('skips results it cannot use and repeats', async () => {
    reply = () => answer({
      features: [
        MOMA, MOMA, {}, { properties: { name: 'No point' } },
        { properties: {}, geometry: { coordinates: [1, 2] } },
        { properties: { name: 'Bad' }, geometry: { coordinates: ['x', 999] } },
      ],
    });
    const res = await find('moma');
    expect(res.body.map((p) => p.name)).toEqual(['MoMA']);
  });

  it('returns an empty list when nothing matches', async () => {
    reply = () => answer({ features: [] });
    expect((await find('zzzz')).body).toEqual([]);
  });

  it.each([
    ['is unreachable', () => { throw new Error('offline'); }],
    ['refuses', () => answer('slow down', 429)],
    ['sends nonsense', () => answer('<html>')],
    ['sends the wrong shape', () => answer({ hello: 1 })],
    ['sends far too much', () => answer('x'.repeat(600 * 1024))],
  ])('gives a plain error when the service %s, and does not remember it', async (_, broken) => {
    const working = reply;
    reply = broken;
    const res = await find('moma');
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('Place search is not working right now. Try again in a moment.');
    reply = working;
    expect((await find('moma')).status).toBe(200);
  });

  it.each(['', '   ', 'a'.repeat(121)])('refuses the search "%s"', async (q) => {
    const res = await find(q);
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('needs a login', async () => {
    expect((await request(app).get('/api/places?q=moma')).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
});
