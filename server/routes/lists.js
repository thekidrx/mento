const express = require('express');

const MAX_NAME_LENGTH = 60;
const MAX_ITEM_LENGTH = 200;
const MAX_PLACE_LENGTH = 200;

const ITEM_SELECT = `SELECT list_items.*, users.display_name AS checked_by_name
  FROM list_items
  LEFT JOIN users ON users.id = list_items.checked_by`;

// Returns { value } with the trimmed text, or { problem: 'required' | 'too_long' }.
function cleanText(value, max) {
  if (typeof value !== 'string') return { problem: 'required' };
  const trimmed = value.trim();
  if (!trimmed) return { problem: 'required' };
  if (trimmed.length > max) return { problem: 'too_long' };
  return { value: trimmed };
}

function isRealDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Reads the optional date and time, which only make sense together. They are
// kept exactly as typed, with no time zone, so 1:00 PM on a trip stays 1:00 PM.
// Returns { date, time } (both null when empty) or { error }.
function cleanWhen(body) {
  const date = body.on_date || null;
  const time = body.at_time || null;
  if (!date && !time) return { date, time };
  if (!time) return { error: 'Add a time too, or leave both empty' };
  if (!date) return { error: 'Add a date too, or leave both empty' };
  if (!isRealDate(date)) return { error: 'That date is not valid' };
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { error: 'That time is not valid' };
  }
  return { date, time };
}

const isWithin = (value, limit) =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;

// Reads the optional { name, lat, lng }. The three are saved together or not
// at all. Returns { name, lat, lng } (all null when empty) or { error }.
function cleanPlace(place) {
  if (place === undefined || place === null) return { name: null, lat: null, lng: null };
  const name = cleanText(place.name, MAX_PLACE_LENGTH);
  if (name.problem || !isWithin(place.lat, 90) || !isWithin(place.lng, 180)) {
    return { error: 'That place is not valid' };
  }
  return { name: name.value, lat: place.lat, lng: place.lng };
}

function createListsRouter(db, { placePhotos }) {
  const router = express.Router();

  function findList(id) {
    return db.prepare('SELECT * FROM lists WHERE id = ?').get(id);
  }

  // Looked up through its list so an item cannot be reached via another list's path.
  function findItem(listId, itemId) {
    return db
      .prepare(`${ITEM_SELECT} WHERE list_items.id = ? AND list_items.list_id = ?`)
      .get(itemId, listId);
  }

  // Sends the 400 and returns null when the name is unusable.
  function readName(req, res) {
    const result = cleanText(req.body.name, MAX_NAME_LENGTH);
    if (result.problem === 'required') {
      res.status(400).json({ error: 'List name is required' });
      return null;
    }
    if (result.problem === 'too_long') {
      res.status(400).json({ error: `List name must be ${MAX_NAME_LENGTH} characters or fewer` });
      return null;
    }
    return result.value;
  }

  // Sends the 400 and returns null when the item text is unusable.
  function readItemText(req, res) {
    const result = cleanText(req.body.text, MAX_ITEM_LENGTH);
    if (result.problem === 'required') {
      res.status(400).json({ error: 'Item text is required' });
      return null;
    }
    if (result.problem === 'too_long') {
      res.status(400).json({ error: `Item text must be ${MAX_ITEM_LENGTH} characters or fewer` });
      return null;
    }
    return result.value;
  }

  // Reads which photo the trip map shows for an item: null for automatic,
  // 'none', or { id } for one of their own. Returns { mode, id } or { error }.
  function cleanPhoto(photo, item) {
    if (photo === undefined || photo === null) return { mode: null, id: null };
    if (photo === 'none') return { mode: 'none', id: null };
    const { id } = photo;
    // The item's current photo is always accepted: if it has been deleted
    // since, that must not stop the rest of the item from being edited.
    const exists =
      Number.isInteger(id) &&
      ((item && item.photo_id === id) || db.prepare('SELECT 1 FROM photos WHERE id = ?').get(id));
    return exists ? { mode: 'own', id } : { error: 'That photo is not available' };
  }

  router.get('/', (req, res) => {
    const lists = db
      .prepare(
        `SELECT lists.*,
                COUNT(list_items.id) AS item_count,
                COUNT(list_items.checked_at) AS checked_count,
                MIN(list_items.on_date) AS first_date,
                MAX(list_items.on_date) AS last_date
         FROM lists
         LEFT JOIN list_items ON list_items.list_id = lists.id
         GROUP BY lists.id
         ORDER BY lists.id DESC`
      )
      .all();
    res.json(lists);
  });

  router.post('/', (req, res) => {
    const name = readName(req, res);
    if (name === null) return;
    const result = db
      .prepare('INSERT INTO lists (name, created_by) VALUES (?, ?)')
      .run(name, req.session.userId);
    res.status(201).json(findList(result.lastInsertRowid));
  });

  router.put('/:id', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    const name = readName(req, res);
    if (name === null) return undefined;
    db.prepare('UPDATE lists SET name = ? WHERE id = ?').run(name, list.id);
    return res.json(findList(list.id));
  });

  router.delete('/:id', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    // Foreign keys are not enforced on this connection, so nothing cascades.
    db.transaction(() => {
      db.prepare('DELETE FROM list_items WHERE list_id = ?').run(list.id);
      db.prepare('DELETE FROM lists WHERE id = ?').run(list.id);
    })();
    return res.json({ ok: true });
  });

  router.get('/:id', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    // The timeline first, by time whether checked or not. Then items with no
    // time: unchecked in the order added, then checked with the most recent on top.
    const items = db
      .prepare(
        `${ITEM_SELECT}
         WHERE list_items.list_id = ?
         ORDER BY (list_items.on_date IS NULL),
                  list_items.on_date,
                  list_items.at_time,
                  CASE WHEN list_items.on_date IS NOT NULL THEN list_items.id END,
                  (list_items.checked_at IS NOT NULL),
                  CASE WHEN list_items.checked_at IS NULL THEN list_items.id END ASC,
                  list_items.checked_at DESC,
                  list_items.id DESC`
      )
      .all(list.id);
    return res.json({ ...list, items });
  });

  // The photo to show at each stop of the trip map, by item id. Stops without
  // one are left out.
  router.get('/:id/stop-photos', async (req, res, next) => {
    try {
      const list = findList(req.params.id);
      if (!list) return res.status(404).json({ error: 'List not found' });
      const stops = db
        .prepare(
          `SELECT list_items.*, photos.id AS own_photo_id, photos.caption
           FROM list_items
           LEFT JOIN photos ON photos.id = list_items.photo_id AND list_items.photo_mode = 'own'
           WHERE list_items.list_id = ? AND on_date IS NOT NULL AND place_name IS NOT NULL
             AND photo_mode IS NOT 'none'
           ORDER BY on_date, at_time, list_items.id`
        )
        .all(list.id);
      const automatic = stops
        .filter((stop) => stop.own_photo_id === null)
        .map((stop) => ({
          id: stop.id, name: stop.place_name, lat: stop.place_lat, lng: stop.place_lng,
        }));
      const photos = await placePhotos.find(automatic);
      for (const stop of stops) {
        if (stop.own_photo_id !== null) {
          photos[stop.id] = { source: 'own', photo_id: stop.own_photo_id, caption: stop.caption };
        }
      }
      return res.json(photos);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/items', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    const text = readItemText(req, res);
    if (text === null) return undefined;
    const when = cleanWhen(req.body);
    if (when.error) return res.status(400).json({ error: when.error });
    const place = cleanPlace(req.body.place);
    if (place.error) return res.status(400).json({ error: place.error });
    const photo = cleanPhoto(place.name ? req.body.photo : null);
    if (photo.error) return res.status(400).json({ error: photo.error });
    const inserted = db
      .prepare(
        `INSERT INTO list_items
           (list_id, text, on_date, at_time, place_name, place_lat, place_lng,
            photo_mode, photo_id, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        list.id,
        text,
        when.date,
        when.time,
        place.name,
        place.lat,
        place.lng,
        photo.mode,
        photo.id,
        req.session.userId
      );
    return res.status(201).json(findItem(list.id, inserted.lastInsertRowid));
  });

  router.put('/:id/items/:itemId', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    const item = findItem(list.id, req.params.itemId);
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    // An edit sends the text (with the date and time); a tick sends only `checked`.
    if (req.body.text !== undefined) {
      const text = readItemText(req, res);
      if (text === null) return undefined;
      const when = cleanWhen(req.body);
      if (when.error) return res.status(400).json({ error: when.error });
      // A page opened before places existed does not send one, and must not wipe it.
      const place =
        req.body.place === undefined
          ? { name: item.place_name, lat: item.place_lat, lng: item.place_lng }
          : cleanPlace(req.body.place);
      if (place.error) return res.status(400).json({ error: place.error });
      let photo = { mode: null, id: null };
      if (place.name) {
        photo =
          req.body.photo === undefined
            ? { mode: item.photo_mode, id: item.photo_id }
            : cleanPhoto(req.body.photo, item);
      }
      if (photo.error) return res.status(400).json({ error: photo.error });
      db.prepare(
        `UPDATE list_items
         SET text = ?, on_date = ?, at_time = ?, place_name = ?, place_lat = ?, place_lng = ?,
             photo_mode = ?, photo_id = ?
         WHERE id = ?`
      ).run(
        text,
        when.date,
        when.time,
        place.name,
        place.lat,
        place.lng,
        photo.mode,
        photo.id,
        item.id
      );
      return res.json(findItem(list.id, item.id));
    }
    const { checked } = req.body;
    if (typeof checked !== 'boolean') {
      return res.status(400).json({ error: 'checked must be true or false' });
    }
    if (checked) {
      // The IS NULL guard keeps the original checker if it is checked again.
      db.prepare(
        `UPDATE list_items SET checked_by = ?, checked_at = datetime('now')
         WHERE id = ? AND checked_at IS NULL`
      ).run(req.session.userId, item.id);
    } else {
      db.prepare('UPDATE list_items SET checked_by = NULL, checked_at = NULL WHERE id = ?').run(
        item.id
      );
    }
    return res.json(findItem(list.id, item.id));
  });

  router.delete('/:id/items/:itemId', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    const item = findItem(list.id, req.params.itemId);
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    db.prepare('DELETE FROM list_items WHERE id = ?').run(item.id);
    return res.json({ ok: true });
  });

  router.post('/:id/clear-checked', (req, res) => {
    const list = findList(req.params.id);
    if (!list) {
      return res.status(404).json({ error: 'List not found' });
    }
    // Timed items stay, so clearing the checklist never erases part of a plan.
    const result = db
      .prepare(
        'DELETE FROM list_items WHERE list_id = ? AND checked_at IS NOT NULL AND on_date IS NULL'
      )
      .run(list.id);
    return res.json({ ok: true, removed: result.changes });
  });

  return router;
}

module.exports = { createListsRouter };
