ALTER TABLE messages ADD COLUMN file_name TEXT;
ALTER TABLE messages ADD COLUMN file_size INTEGER;
ALTER TABLE messages ADD COLUMN file_digest TEXT;
ALTER TABLE messages ADD COLUMN file_data TEXT;
CREATE TABLE IF NOT EXISTS emulator_rooms (room TEXT PRIMARY KEY, session_stamp TEXT NOT NULL);
