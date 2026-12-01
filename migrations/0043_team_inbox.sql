-- Team inbox (owner request, 2026-12-01): every customer chat (LINE / WhatsApp) gets a state like a shared inbox —
-- open / snoozed / closed, a few labels, and internal notes only the team sees. Nothing existing is dropped or rewritten.
-- A new customer message reopens the chat (done in code); a snooze that has run out counts as open (computed on read).
ALTER TABLE line_contacts ADD COLUMN status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','snoozed','closed'));
ALTER TABLE line_contacts ADD COLUMN snoozed_until TEXT;
ALTER TABLE line_contacts ADD COLUMN labels TEXT NOT NULL DEFAULT '[]' CHECK (length(labels) <= 200);

-- Internal notes: never sent to the customer. Deleted with the chat after 30 days like the messages.
CREATE TABLE line_notes (
  id            TEXT PRIMARY KEY,
  line_user_id  TEXT NOT NULL REFERENCES line_contacts(line_user_id) ON DELETE CASCADE,
  content       TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_line_notes_user ON line_notes(line_user_id, created_at);
