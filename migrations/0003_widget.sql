-- Public, read-only feed for home-screen widgets: active subscriptions and EMIs
-- as plain JSON. One row. Only the app holding the owner key can replace it;
-- owner is a SHA-256 of that key, so the key itself is never stored.
CREATE TABLE IF NOT EXISTS widget_feed (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  owner      TEXT NOT NULL,
  data       TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
