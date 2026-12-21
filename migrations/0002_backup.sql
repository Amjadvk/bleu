-- Encrypted backups of the app's data, one row per recovery code.
-- id is a hash of the code and data is AES-GCM ciphertext made on the phone,
-- so the server can't read the data or work out the code.
CREATE TABLE IF NOT EXISTS backups (
  id         TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
