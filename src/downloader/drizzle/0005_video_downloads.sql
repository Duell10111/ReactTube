CREATE TABLE `download_job` (
	`video_id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'video' NOT NULL,
	`quality_height` integer NOT NULL,
	`state` text NOT NULL,
	`title` text,
	`thumbnail_url` text,
	`bytes_done` integer DEFAULT 0 NOT NULL,
	`bytes_total` integer DEFAULT 0 NOT NULL,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `video` ADD `kind` text DEFAULT 'audio' NOT NULL;--> statement-breakpoint
ALTER TABLE `video` ADD `channelId` text;--> statement-breakpoint
ALTER TABLE `video` ADD `description` text;--> statement-breakpoint
ALTER TABLE `video` ADD `qualityHeight` integer;--> statement-breakpoint
ALTER TABLE `video` ADD `sizeBytes` integer;--> statement-breakpoint
ALTER TABLE `video` ADD `downloadedAt` integer;--> statement-breakpoint
ALTER TABLE `video` ADD `manifestJson` text;--> statement-breakpoint
ALTER TABLE `video` ADD `chaptersJson` text;