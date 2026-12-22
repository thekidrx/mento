const express = require('express');
const { createBooth, BoothError } = require('../boothState');
const { createPhotoStore, MAX_IMAGE_BYTES, MAX_THUMB_BYTES } = require('../photoStore');
const { decodeJpeg, isValidTakenOn } = require('../photoValidation');

const MAX_SHOT_BYTES = 600 * 1024;
const MAX_DEVICE_ID_LENGTH = 100;

function readJpeg(value, maxBytes) {
  const { buffer, problem } = decodeJpeg(value, maxBytes);
  if (problem === 'too_large') throw new BoothError(413, 'Photo is too large');
  if (problem) throw new BoothError(400, 'Photo must be a JPEG image');
  return buffer;
}

function readDeviceId(req) {
  const { deviceId } = req.body;
  if (typeof deviceId !== 'string' || !deviceId || deviceId.length > MAX_DEVICE_ID_LENGTH) {
    throw new BoothError(400, 'A device id is required');
  }
  return deviceId;
}

function createBoothRouter(db, photosDir, { now } = {}) {
  const router = express.Router();
  const store = createPhotoStore(db, photosDir);
  const booth = createBooth({
    now,
    getUsers: () => db.prepare('SELECT id, display_name FROM users ORDER BY id').all(),
  });

  router.post('/enter', (req, res) => {
    res.json(booth.enter(req.session.userId, readDeviceId(req)));
  });

  router.post('/sync', (req, res) => {
    res.json(booth.sync(req.session.userId, readDeviceId(req)));
  });

  router.post('/ready', (req, res) => {
    res.json(booth.setReady(req.session.userId, readDeviceId(req), req.body.ready === true));
  });

  router.post('/leave', (req, res) => {
    booth.leave(req.session.userId, readDeviceId(req));
    res.json({ ok: true });
  });

  router.post('/rounds/:id/shots/:n', (req, res) => {
    const deviceId = readDeviceId(req);
    const image = readJpeg(req.body.image, MAX_SHOT_BYTES);
    booth.addShot(req.session.userId, deviceId, req.params.id, Number(req.params.n), image);
    res.json({ ok: true });
  });

  router.get('/rounds/:id/shots/:userId/:n', (req, res) => {
    const shot = booth.getShot(req.params.id, req.params.userId, req.params.n);
    res.set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(shot);
  });

  // Everything here is synchronous, so two saves at once cannot both store.
  router.post('/rounds/:id/save', (req, res) => {
    const round = booth.finishedRound(req.params.id);
    const existing = round.savedPhotoId !== null && store.publicPhoto(round.savedPhotoId);
    if (existing) return res.json(existing);

    const image = readJpeg(req.body.image, MAX_IMAGE_BYTES);
    const thumb = readJpeg(req.body.thumb, MAX_THUMB_BYTES);
    const { taken_on: takenOn } = req.body;
    if (!isValidTakenOn(takenOn)) throw new BoothError(400, 'A valid date is required');
    const photo = store.add({
      image,
      thumb,
      takenOn,
      caption: 'Photo booth',
      userId: req.session.userId,
    });
    round.savedPhotoId = photo.id;
    return res.json(photo);
  });

  router.use((err, req, res, next) => {
    if (!(err instanceof BoothError)) return next(err);
    return res.status(err.status).json({ error: err.message });
  });

  return router;
}

module.exports = { createBoothRouter };
