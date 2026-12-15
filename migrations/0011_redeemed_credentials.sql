CREATE TABLE `redeemed_credentials` (
	`digest` text PRIMARY KEY NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `redeemed_expiry` ON `redeemed_credentials` (`expires`);