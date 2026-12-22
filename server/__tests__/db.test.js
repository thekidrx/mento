// server/__tests__/db.test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { createDb } = require('../db');

// The tables as they were before items could have a date and time.
const OLD_SCHEMA = `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, display_name TEXT NOT NULL
);
CREATE TABLE lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE list_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id),
  text TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT
);
INSERT INTO users (username, password_hash, display_name) VALUES ('ryan', 'x', 'Ryan');
INSERT INTO lists (name, created_by) VALUES ('Groceries', 1), ('Movies', 1);
INSERT INTO list_items (list_id, text, created_by, checked_by, checked_at) VALUES
  (1, 'Milk', 1, NULL, NULL),
  (1, 'Eggs', 1, 1, '2026-11-09 10:00:00'),
  (2, 'Totoro', 1, NULL, NULL);
`;

describe('upgrading a database that already holds lists', () => {
  let dir;
  let file;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-db-'));
    file = path.join(dir, 'app.db');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('keeps every row, gives old items no time, and can start again', () => {
    const old = new Database(file);
    old.exec(OLD_SCHEMA);
    const listsBefore = old.prepare('SELECT * FROM lists').all();
    const itemsBefore = old.prepare('SELECT * FROM list_items').all();
    old.close();

    for (let start = 0; start < 2; start += 1) {
      const db = createDb(file);
      expect(db.prepare('SELECT * FROM lists').all()).toEqual(listsBefore);
      expect(db.prepare('SELECT * FROM list_items').all()).toEqual(
        itemsBefore.map((item) => ({
          ...item,
          on_date: null,
          at_time: null,
          place_name: null,
          place_lat: null,
          place_lng: null,
        }))
      );
      db.close();
    }
  });

  it('adds places to a database that already has dates and times', () => {
    const old = new Database(file);
    old.exec(OLD_SCHEMA);
    old.exec(`ALTER TABLE list_items ADD COLUMN on_date TEXT;
      ALTER TABLE list_items ADD COLUMN at_time TEXT;
      UPDATE list_items SET on_date = '2027-01-15', at_time = '13:00' WHERE id = 1;`);
    old.close();

    const db = createDb(file);
    expect(db.prepare('SELECT * FROM list_items WHERE id = 1').get()).toMatchObject({
      text: 'Milk', on_date: '2027-01-15', at_time: '13:00', place_name: null, place_lat: null,
    });
    db.close();
  });

  it('keeps the photo picked for an item when items get several', () => {
    const old = new Database(file);
    old.exec(OLD_SCHEMA);
    old.exec(`CREATE TABLE photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT, file_key TEXT UNIQUE NOT NULL, taken_on TEXT NOT NULL,
        caption TEXT, created_by INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE place_photos (place_key TEXT PRIMARY KEY);
      INSERT INTO photos (file_key, taken_on, created_by) VALUES ('a', '2026-01-01', 1);
      ALTER TABLE list_items ADD COLUMN photo_mode TEXT;
      ALTER TABLE list_items ADD COLUMN photo_id INTEGER;
      UPDATE list_items SET photo_mode = 'own', photo_id = 1 WHERE id = 1;
      UPDATE list_items SET photo_mode = 'own', photo_id = 99 WHERE id = 2;
      UPDATE list_items SET photo_mode = 'none' WHERE id = 3;`);
    old.close();

    for (let start = 0; start < 2; start += 1) {
      const db = createDb(file);
      expect(db.prepare('SELECT * FROM list_item_photos').all()).toEqual([
        { item_id: 1, photo_id: 1, position: 0 },
      ]);
      expect(db.prepare('SELECT text FROM list_items').pluck().all()).toEqual([
        'Milk', 'Eggs', 'Totoro',
      ]);
      expect(db.prepare('SELECT COUNT(*) FROM photos').pluck().get()).toBe(1);
      db.close();
    }
  });
});
