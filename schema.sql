CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL CHECK(room IN ('board','design','build')), role TEXT NOT NULL CHECK(role IN ('owner','assistant')), client_id TEXT NOT NULL, text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 4000), created_at INTEGER NOT NULL, UNIQUE(room,role,client_id));
CREATE INDEX IF NOT EXISTS messages_room_id ON messages(room,id);
CREATE TABLE IF NOT EXISTS login_limits (id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('owner','assistant')), created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY, label TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('owner','assistant')), created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS subagents (id TEXT PRIMARY KEY, name TEXT NOT NULL, project TEXT NOT NULL, task TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL);
