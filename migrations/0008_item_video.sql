CREATE TABLE `pending_videos` (
	`capture` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`access` text,
	`valid_until` integer,
	`approval` text,
	`read` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pending_videos_access_unique` ON `pending_videos` (`access`);--> statement-breakpoint
ALTER TABLE `items` ADD `title` text;--> statement-breakpoint
ALTER TABLE `items` ADD `video` text;