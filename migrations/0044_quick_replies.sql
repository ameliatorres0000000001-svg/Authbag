-- Quick replies for the team inbox (owner-approved list of Khmer texts staff tap to fill the reply box; the AI never sends them).
-- The text is Khmer: it still goes through "translate, read, then send" like any reply. No prices (zero-price policy).
CREATE TABLE line_quick_replies (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  text_km    TEXT NOT NULL CHECK (length(text_km) BETWEEN 1 AND 1000),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
