CREATE TABLE `invitations` (
	`digest` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`description` text,
	`photo` text,
	`tags` text NOT NULL,
	`criteria` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`exchanged` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `items_owner` ON `items` (`owner`);--> statement-breakpoint
CREATE TABLE `participants` (
	`proposal` text NOT NULL,
	`owner` text NOT NULL,
	`give` text NOT NULL,
	`receive` text NOT NULL,
	`reason` text NOT NULL,
	`decision` text,
	PRIMARY KEY(`proposal`, `owner`),
	FOREIGN KEY (`proposal`) REFERENCES `proposals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`give`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`receive`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `participant_owner` ON `participants` (`owner`);--> statement-breakpoint
CREATE INDEX `participant_item` ON `participants` (`give`);--> statement-breakpoint
CREATE TABLE `proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL
);
