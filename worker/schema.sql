CREATE TABLE `mons` (
	`id` integer PRIMARY KEY NOT NULL,
	`rev` integer NOT NULL,
	`file` text DEFAULT '' NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`name` text DEFAULT '' NOT NULL,
    `suggestions` text DEFAULT '' NOT NULL,
	`type` text DEFAULT '' NOT NULL,
	`type2` text DEFAULT '' NOT NULL,
	`material` text DEFAULT '' NOT NULL,
	`material2` text DEFAULT '' NOT NULL,
	`personality` text DEFAULT '' NOT NULL,
	`brilliance` text DEFAULT '' NOT NULL,
	`starred` integer DEFAULT 0 NOT NULL,
	`edit` text DEFAULT '' NOT NULL,
	size integer, x real, y real,
    `crop` text DEFAULT '' NOT NULL,
    `background` integer NOT NULL DEFAULT 0 CHECK (background IN (0,1)),
    `disabled` integer NOT NULL DEFAULT 0 CHECK (disabled IN (0,1)),
    `landscape` integer NOT NULL DEFAULT 0 CHECK (landscape IN (0,1))
);
CREATE UNIQUE INDEX `mons_revision` ON `mons` (`rev`);
CREATE TABLE naming_corpus (
  id INTEGER PRIMARY KEY,
  names TEXT NOT NULL
);
-- Saved image-specific trios. Only the currently visible three go to the gallery.
CREATE TABLE naming_sets (
  mon INTEGER PRIMARY KEY REFERENCES mons(id) ON DELETE CASCADE,
  sets TEXT NOT NULL
);
CREATE TABLE comparison_v1 (
  image TEXT PRIMARY KEY,
  result TEXT NOT NULL
);
CREATE TABLE gallery_features_v1 (
  image TEXT PRIMARY KEY,
  vector TEXT NOT NULL
);
CREATE TABLE gallery_sort_v1 (
  image TEXT PRIMARY KEY,
  color REAL,
  closeness REAL
);
CREATE TABLE gallery_peers_v1 (
  id INTEGER PRIMARY KEY,
  image TEXT NOT NULL,
  result TEXT NOT NULL
);
CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`mon` integer NOT NULL,
	`body` text NOT NULL,
	`author` text NOT NULL,
	`created` integer NOT NULL
);
