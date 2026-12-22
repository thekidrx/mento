const express = require('express');

// Finds places by name using OpenStreetMap data. Free, needs no account, and
// asks to be used lightly: one request per press of Find, with answers kept
// for an hour. Only the search words are sent, never who is asking.
const SEARCH_URL = 'https://photon.komoot.io/api/';
const MAX_QUERY_LENGTH = 120;
const MAX_RESULTS = 5;
const MAX_RESPONSE_BYTES = 512 * 1024;
const TIMEOUT_MS = 8000;
const CACHE_MS = 60 * 60 * 1000;
const CACHE_ENTRIES = 200;

function toPlace(feature) {
  const p = feature?.properties;
  const [lng, lat] = feature?.geometry?.coordinates || [];
  if (!p || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street;
  if (!name) return null;
  const detail = [street, p.city, p.state, p.country].filter((part) => part && part !== name);
  return { name, detail: [...new Set(detail)].join(', '), lat, lng };
}

async function readLimited(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_RESPONSE_BYTES) throw new Error('Place search answer is too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function createPlacesRouter({ fetch = globalThis.fetch, now = Date.now } = {}) {
  const router = express.Router();
  const cache = new Map();

  async function search(query) {
    const url = new URL(SEARCH_URL);
    url.search = new URLSearchParams({ q: query, limit: MAX_RESULTS, lang: 'en' }).toString();
    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': 'private-trip-planner/1.0' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Place search answered ${response.status}`);
    const { features } = await readLimited(response);
    if (!Array.isArray(features)) throw new Error('Place search sent an unexpected answer');

    const seen = new Set();
    return features
      .map(toPlace)
      .filter((place) => {
        const key = place && `${place.name}|${place.detail}`;
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, MAX_RESULTS);
  }

  router.get('/', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query) return res.status(400).json({ error: 'Type a place to look for' });
    if (query.length > MAX_QUERY_LENGTH) {
      return res.status(400).json({ error: 'That search is too long' });
    }

    const key = query.toLowerCase();
    const known = cache.get(key);
    if (known && now() - known.at <= CACHE_MS) return res.json(known.places);

    try {
      const places = await search(query);
      cache.delete(key);
      cache.set(key, { at: now(), places });
      if (cache.size > CACHE_ENTRIES) cache.delete(cache.keys().next().value);
      return res.json(places);
    } catch (err) {
      console.warn(`Place search failed: ${err.message}`);
      return res
        .status(502)
        .json({ error: 'Place search is not working right now. Try again in a moment.' });
    }
  });

  return router;
}

module.exports = { createPlacesRouter };
