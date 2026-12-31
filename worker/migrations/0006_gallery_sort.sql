CREATE TABLE IF NOT EXISTS gallery_sort_v1 (
  image TEXT PRIMARY KEY,
  color REAL,
  closeness REAL
);
CREATE TABLE IF NOT EXISTS gallery_peers_v1 (
  id INTEGER PRIMARY KEY,
  image TEXT NOT NULL,
  result TEXT NOT NULL
);
