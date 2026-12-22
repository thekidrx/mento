const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');

// CREATE TABLE IF NOT EXISTS leaves an existing table as it is, so columns
// added after the first release have to be added to older databases here.
const ADDED_COLUMNS = [
  { table: 'list_items', column: 'on_date', type: 'TEXT' },
  { table: 'list_items', column: 'at_time', type: 'TEXT' },
  { table: 'list_items', column: 'place_name', type: 'TEXT' },
  { table: 'list_items', column: 'place_lat', type: 'REAL' },
  { table: 'list_items', column: 'place_lng', type: 'REAL' },
];

const hasColumn = (db, table, column) =>
  db.pragma(`table_info(${table})`).some((c) => c.name === column);

function addMissingColumns(db) {
  for (const { table, column, type } of ADDED_COLUMNS) {
    if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

// Items used to have one photo, either their own or one found on Wikipedia.
// Moves the ones they picked into list_item_photos. Dropping the old columns
// is what makes this happen only once.
function moveOldPhotoChoices(db) {
  db.exec('DROP TABLE IF EXISTS place_photos'); // only held Wikipedia lookups
  if (!hasColumn(db, 'list_items', 'photo_mode')) return;
  db.transaction(() => {
    db.exec(`
      INSERT OR IGNORE INTO list_item_photos (item_id, photo_id, position)
        SELECT list_items.id, photos.id, 0
        FROM list_items JOIN photos ON photos.id = list_items.photo_id
        WHERE list_items.photo_mode = 'own';
      ALTER TABLE list_items DROP COLUMN photo_mode;
      ALTER TABLE list_items DROP COLUMN photo_id;
    `);
  })();
}

function createDb(dbPath = DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  addMissingColumns(db);
  moveOldPhotoChoices(db);
  return db;
}

module.exports = { createDb, DB_PATH };
