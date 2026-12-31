-- Saved image-specific trios. Only the currently visible three go to the gallery.
CREATE TABLE IF NOT EXISTS naming_sets (
  mon INTEGER PRIMARY KEY REFERENCES mons(id) ON DELETE CASCADE,
  sets TEXT NOT NULL
);
