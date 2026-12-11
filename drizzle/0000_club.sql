CREATE TABLE players (id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, nick TEXT UNIQUE, name TEXT NOT NULL, seen INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE friendships (sender TEXT NOT NULL, receiver TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(sender,receiver));
--> statement-breakpoint
CREATE TABLE games (id TEXT PRIMARY KEY, white TEXT NOT NULL, black TEXT, preset TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, quick INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX games_quick ON games (quick, preset, created);
