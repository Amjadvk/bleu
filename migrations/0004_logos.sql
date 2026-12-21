-- Logos for the widget feed, drawn by the Worker as 128 px PNGs. Rows are
-- registered by the app when it publishes the feed (spec = how to draw it), and
-- the PNG is filled in on first request. missing = the source had no usable logo.
CREATE TABLE IF NOT EXISTS logos (
  slug       TEXT PRIMARY KEY,
  spec       TEXT NOT NULL,
  png        BLOB,
  missing    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
