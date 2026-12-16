CREATE TABLE IF NOT EXISTS month_themes (
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  custom_theme_name TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (year, month)
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  entry_date TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  sticker TEXT NOT NULL DEFAULT '✨',
  image_key TEXT NOT NULL,
  tilt REAL NOT NULL DEFAULT 0,
  sparkles INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_memories_year_month ON memories (year, month, entry_date DESC);
