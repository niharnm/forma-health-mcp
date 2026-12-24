CREATE TABLE fitness (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, records TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE grants (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, scope TEXT NOT NULL, token TEXT NOT NULL UNIQUE, client TEXT, refresh TEXT UNIQUE, expires INTEGER, deadline INTEGER, last_sync TEXT, latest_date TEXT);
--> statement-breakpoint
CREATE INDEX owner_grants ON grants(owner);
--> statement-breakpoint
CREATE TABLE pending (id TEXT PRIMARY KEY, body TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX pending_expiry ON pending(expires);
