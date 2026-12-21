-- One row per device that turned on reminders.
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint   TEXT PRIMARY KEY,
  tz         TEXT NOT NULL DEFAULT 'UTC',
  -- [{ id, name, endsOn }] sent by the app whenever items change
  reminders  TEXT NOT NULL DEFAULT '[]',
  -- [{ title, body, tag }] waiting for the service worker to pick up
  inbox      TEXT NOT NULL DEFAULT '[]',
  -- keys of reminders already sent, so each one goes out once
  sent       TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
