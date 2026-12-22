const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_THUMB_BYTES = 300 * 1024;

// Columns are named one by one so file_key can never reach a response.
const PHOTO_SELECT = `SELECT photos.id, photos.taken_on, photos.caption, photos.created_by,
         photos.created_at, users.display_name
  FROM photos
  JOIN users ON users.id = photos.created_by`;

// Keeps a photo's two files and its row together. Used by the Photos page
// and by the photo booth.
function createPhotoStore(db, photosDir) {
  fs.mkdirSync(photosDir, { recursive: true });

  function publicPhoto(id) {
    return db.prepare(`${PHOTO_SELECT} WHERE photos.id = ?`).get(id);
  }

  function filePaths(row) {
    return {
      image: path.join(photosDir, `${row.file_key}.jpg`),
      thumb: path.join(photosDir, `${row.file_key}.thumb.jpg`),
    };
  }

  // image and thumb are buffers that have already been checked.
  function add({ image, thumb, takenOn, caption, userId }) {
    // The name comes from the server only, never from the request.
    const fileKey = crypto.randomBytes(16).toString('hex');
    const files = filePaths({ file_key: fileKey });
    try {
      fs.writeFileSync(files.image, image);
      fs.writeFileSync(files.thumb, thumb);
      const { lastInsertRowid } = db
        .prepare(
          'INSERT INTO photos (file_key, taken_on, caption, created_by) VALUES (?, ?, ?, ?)'
        )
        .run(fileKey, takenOn, caption, userId);
      return publicPhoto(lastInsertRowid);
    } catch (err) {
      // Without a row nothing points at these files, so do not leave them behind.
      fs.rmSync(files.image, { force: true });
      fs.rmSync(files.thumb, { force: true });
      throw err;
    }
  }

  return { publicPhoto, filePaths, add };
}

module.exports = { createPhotoStore, PHOTO_SELECT, MAX_IMAGE_BYTES, MAX_THUMB_BYTES };
