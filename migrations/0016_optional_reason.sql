PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_participants` (
	`proposal` text NOT NULL,
	`owner` text NOT NULL,
	`give` text NOT NULL,
	`receive` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`matched_tags` text,
	`interest_id` text,
	`decision` text,
	PRIMARY KEY(`proposal`, `owner`),
	FOREIGN KEY (`proposal`) REFERENCES `proposals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`give`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`receive`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_participants`("proposal", "owner", "give", "receive", "reason", "matched_tags", "interest_id", "decision") SELECT "proposal", "owner", "give", "receive", "reason", "matched_tags", "interest_id", "decision" FROM `participants`;--> statement-breakpoint
DROP TABLE `participants`;--> statement-breakpoint
ALTER TABLE `__new_participants` RENAME TO `participants`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `participant_owner` ON `participants` (`owner`);--> statement-breakpoint
CREATE INDEX `participant_item` ON `participants` (`give`);