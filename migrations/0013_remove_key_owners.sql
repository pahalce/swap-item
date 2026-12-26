-- Everything of the people who only had a key. They cannot log in any more.
-- The periodic run deletes the files of recordings that no capture refers to.
INSERT INTO pending_videos(capture,id)
SELECT lower(hex(randomblob(32))),substr(video,length('/items/videos/')+1) FROM items
WHERE video LIKE '/items/videos/%' AND owner NOT IN (SELECT owner FROM accounts);
--> statement-breakpoint
CREATE TABLE `gone_proposals` AS
SELECT DISTINCT proposal AS id FROM participants WHERE owner NOT IN (SELECT owner FROM accounts);
--> statement-breakpoint
DELETE FROM participants WHERE proposal IN (SELECT id FROM gone_proposals);
--> statement-breakpoint
DELETE FROM proposals WHERE id IN (SELECT id FROM gone_proposals);
--> statement-breakpoint
DROP TABLE `gone_proposals`;
--> statement-breakpoint
DELETE FROM interests WHERE give IN (SELECT id FROM items WHERE owner NOT IN (SELECT owner FROM accounts))
OR target IN (SELECT id FROM items WHERE owner NOT IN (SELECT owner FROM accounts));
--> statement-breakpoint
DELETE FROM passes WHERE owner NOT IN (SELECT owner FROM accounts) OR target IN (SELECT id FROM items WHERE owner NOT IN (SELECT owner FROM accounts));
--> statement-breakpoint
DELETE FROM items WHERE owner NOT IN (SELECT owner FROM accounts);
--> statement-breakpoint
DELETE FROM matching_reports WHERE owner NOT IN (SELECT owner FROM accounts);
--> statement-breakpoint
DELETE FROM item_captures WHERE owner NOT IN (SELECT owner FROM accounts);
--> statement-breakpoint
DROP TABLE `item_sessions`;
--> statement-breakpoint
DROP TABLE `captures`;
--> statement-breakpoint
DROP TABLE `invitations`;
--> statement-breakpoint
DROP TABLE `onboardings`;
