CREATE TABLE `interests` (
	`id` text NOT NULL,
	`give` text NOT NULL,
	`target` text NOT NULL,
	PRIMARY KEY(`give`, `target`),
	FOREIGN KEY (`give`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `interests_id_unique` ON `interests` (`id`);--> statement-breakpoint
CREATE INDEX `interests_target` ON `interests` (`target`);--> statement-breakpoint
ALTER TABLE `items` ADD `search_text` text;--> statement-breakpoint
ALTER TABLE `participants` ADD `interest_id` text;