ALTER TABLE players ADD COLUMN password_hash TEXT;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN avatar TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX players_avatar ON players (avatar) WHERE avatar IS NOT NULL;
--> statement-breakpoint
CREATE TABLE login_sessions (digest TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX login_sessions_expires ON login_sessions (expires);
--> statement-breakpoint
CREATE TABLE auth_limits (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX auth_limits_expires ON auth_limits (expires);
