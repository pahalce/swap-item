CREATE TABLE `client_connections` (
	`owner` text NOT NULL,
	`client` text NOT NULL,
	`generation` text NOT NULL,
	PRIMARY KEY(`owner`, `client`)
);
--> statement-breakpoint
CREATE TABLE `google_identities` (
	`subject` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `google_identities_owner_unique` ON `google_identities` (`owner`);--> statement-breakpoint
CREATE TABLE `login_flows` (
	`digest` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`nonce` text NOT NULL,
	`verifier` text NOT NULL,
	`authorization` text,
	`link_session` text,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `web_sessions` (
	`digest` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`expires` integer NOT NULL
);
