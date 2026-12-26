-- Exchanges are between two people now. Open proposals among more of them are closed.
UPDATE proposals SET status='cancelled' WHERE status='pending'
AND (SELECT count(*) FROM participants WHERE proposal=proposals.id)>2;
--> statement-breakpoint
DROP TABLE `matching_reports`;
--> statement-breakpoint
DROP TABLE `search_progress`;
