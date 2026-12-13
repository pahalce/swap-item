CREATE TABLE `captures` (
	`digest` text PRIMARY KEY NOT NULL,
	`invitation` text NOT NULL,
	`draft` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`invitation`) REFERENCES `invitations`(`digest`) ON UPDATE no action ON DELETE cascade
);
