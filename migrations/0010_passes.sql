CREATE TABLE `passes` (
	`owner` text NOT NULL,
	`target` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`owner`, `target`),
	FOREIGN KEY (`target`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `passes_target` ON `passes` (`target`);