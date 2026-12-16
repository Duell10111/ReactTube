CREATE TABLE `playlist_import_entry` (
	`link_id` text NOT NULL,
	`position` integer NOT NULL,
	`source_key` text NOT NULL,
	`occurrence` integer NOT NULL,
	`title` text NOT NULL,
	`artists` text NOT NULL,
	`duration_ms` integer,
	`video_id` text,
	`status` text NOT NULL,
	PRIMARY KEY(`link_id`, `source_key`, `occurrence`),
	FOREIGN KEY (`link_id`) REFERENCES `playlist_import_link`(`id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `playlist_import_link` (
	`id` text PRIMARY KEY NOT NULL,
	`target_playlist_id` text NOT NULL,
	`target_kind` text NOT NULL,
	`account_id` text,
	`source` text NOT NULL,
	`source_ref` text,
	`source_name` text NOT NULL,
	`sync_mode` text DEFAULT 'addOnly' NOT NULL,
	`last_synced_at` integer NOT NULL,
	`last_source_hash` text NOT NULL,
	`truncated` integer DEFAULT false NOT NULL
);
