CREATE TABLE `mons` (
	`id` integer PRIMARY KEY NOT NULL,
	`rev` integer NOT NULL,
	`file` text DEFAULT '' NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`type` text DEFAULT '' NOT NULL,
	`material` text DEFAULT '' NOT NULL,
	`personality` text DEFAULT '' NOT NULL,
	`brilliance` text DEFAULT '' NOT NULL,
	`starred` integer DEFAULT 0 NOT NULL,
	`edit` text DEFAULT '' NOT NULL,
	size integer, x real, y real,
    `crop` text DEFAULT '' NOT NULL
);
CREATE UNIQUE INDEX `mons_revision` ON `mons` (`rev`);
CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`mon` integer NOT NULL,
	`body` text NOT NULL,
	`author` text NOT NULL,
	`created` integer NOT NULL
);
