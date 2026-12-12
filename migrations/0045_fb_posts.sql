-- Facebook Page posts (owner request, 2026-12-12). The AI only DRAFTS a Khmer caption from the shop's own photos;
-- staff read, edit and approve; only then is it sent to the Page. Photos are kept in R2 only until the post is sent.
CREATE TABLE fb_posts (
  id            TEXT PRIMARY KEY,
  caption       TEXT NOT NULL CHECK (length(caption) BETWEEN 1 AND 3000),
  tip           TEXT,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'posted', 'failed')),
  scheduled_for TEXT,
  target_kh     INTEGER NOT NULL DEFAULT 1 CHECK (target_kh IN (0, 1)),
  fb_post_id    TEXT,
  error         TEXT,
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at       TEXT
);
CREATE INDEX fb_posts_status ON fb_posts (status, created_at);

CREATE TABLE fb_post_photos (
  id      TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES fb_posts(id) ON DELETE CASCADE,
  r2_key  TEXT NOT NULL,
  mime    TEXT NOT NULL,
  sort    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX fb_post_photos_post ON fb_post_photos (post_id, sort);
