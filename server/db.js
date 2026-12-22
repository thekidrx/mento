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
  { table: 'list_items', column: 'photo_mode', type: 'TEXT' },
  { table: 'list_items', column: 'photo_id', type: 'INTEGER' },
];

function addMissingColumns(db) {
  for (const { table, column, type } of ADDED_COLUMNS) {
    const exists = db.pragma(`table_info(${table})`).some((c) => c.name === column);
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

function createDb(dbPath = DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  addMissingColumns(db);
  return db;
}

module.exports = { createDb, DB_PATH };
