CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  date TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wordle_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT UNIQUE NOT NULL,
  word TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wordle_guesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_id INTEGER NOT NULL REFERENCES wordle_days(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  guess TEXT NOT NULL,
  feedback TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(day_id, user_id, guess)
);

CREATE TABLE IF NOT EXISTS sudoku_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT UNIQUE NOT NULL,
  puzzle TEXT NOT NULL,
  solution TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sudoku_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_id INTEGER NOT NULL REFERENCES sudoku_days(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  started_at TEXT,
  finished_at TEXT,
  UNIQUE(day_id, user_id)
);

CREATE TABLE IF NOT EXISTS lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS list_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id),
  text TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT,
  on_date TEXT,
  at_time TEXT,
  place_name TEXT,
  place_lat REAL,
  place_lng REAL
);

CREATE TABLE IF NOT EXISTS list_item_photos (
  item_id INTEGER NOT NULL REFERENCES list_items(id),
  photo_id INTEGER NOT NULL REFERENCES photos(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (item_id, photo_id)
);

CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_key TEXT UNIQUE NOT NULL,
  taken_on TEXT NOT NULL,
  caption TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spot_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT UNIQUE NOT NULL,
  seed INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS spot_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day_id INTEGER NOT NULL REFERENCES spot_days(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  started_at_ms INTEGER NOT NULL,
  wrong_taps INTEGER NOT NULL DEFAULT 0,
  UNIQUE(day_id, user_id)
);

CREATE TABLE IF NOT EXISTS spot_finds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  result_id INTEGER NOT NULL REFERENCES spot_results(id),
  difference_index INTEGER NOT NULL,
  found_at_ms INTEGER NOT NULL,
  UNIQUE(result_id, difference_index)
);
