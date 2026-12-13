CREATE TABLE `matching_reports` (
	`owner` text PRIMARY KEY NOT NULL,
	`checked_at` integer NOT NULL,
	`searching` integer NOT NULL,
	`drafts` integer NOT NULL,
	`unanswered` integer NOT NULL,
	`waiting` integer NOT NULL,
	`exchanged` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `items` ADD `preference` text;