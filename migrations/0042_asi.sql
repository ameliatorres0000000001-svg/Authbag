-- Authenticity Structure Intelligence (ASI): model-specific reference records and the analysis history.
-- Nothing here is an expert outcome or a certificate: the ASI assessment is an AI result from photos (CLAUDE.md).

-- Reference records: Brand → Model → Size → Material → Era → Variation. Starts EMPTY (no invented specifications);
-- staff add records with a source. Versioned: an edit adds a new version and retires the old one, so an analysis can always
-- point to the exact record it used.
CREATE TABLE asi_references (
  id                  TEXT PRIMARY KEY,
  brand_id            TEXT NOT NULL REFERENCES brands(id),
  model_id            TEXT REFERENCES models(id),
  model_name          TEXT NOT NULL CHECK (length(model_name) BETWEEN 1 AND 120),
  size                TEXT CHECK (size IS NULL OR length(size) <= 60),
  material            TEXT CHECK (material IS NULL OR length(material) <= 120),
  era                 TEXT CHECK (era IS NULL OR length(era) <= 60),
  variation           TEXT CHECK (variation IS NULL OR length(variation) <= 120),
  -- verified construction facts per skill: {"structure":"…","material":"…","stitching":"…","hardware":"…","logo":"…","identifier":"…","interior":"…","era":"…"}
  specs_json          TEXT NOT NULL DEFAULT '{}' CHECK (length(specs_json) <= 12000),
  source_url          TEXT CHECK (source_url IS NULL OR length(source_url) <= 500),
  source_reliability  TEXT NOT NULL DEFAULT 'unknown' CHECK (source_reliability IN ('official','authorized_dealer','expert','community','unknown')),
  verification_status TEXT NOT NULL DEFAULT 'draft' CHECK (verification_status IN ('draft','verified','retired')),
  version             INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by          TEXT REFERENCES users(id),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_asi_references_lookup ON asi_references(brand_id, model_name, verification_status);

-- One row per analysis run, append-only (the history). The reference snapshot says exactly which reference photos and which
-- reference record (id + version) the AI was given.
CREATE TABLE asi_analyses (
  id                 TEXT PRIMARY KEY,
  request_id         TEXT NOT NULL REFERENCES verify_requests(id) ON DELETE CASCADE,
  engine_version     INTEGER NOT NULL,
  lang               TEXT NOT NULL CHECK (lang IN ('km','en')),
  model              TEXT,
  reference_kind     TEXT CHECK (reference_kind IS NULL OR reference_kind IN ('exact_model','brand_standard','none')),
  reference_json     TEXT CHECK (reference_json IS NULL OR length(reference_json) <= 6000),
  components_json    TEXT CHECK (components_json IS NULL OR length(components_json) <= 60000),
  photos_json        TEXT CHECK (photos_json IS NULL OR length(photos_json) <= 6000),
  summary            TEXT CHECK (summary IS NULL OR length(summary) <= 800),
  assessment         TEXT CHECK (assessment IS NULL OR assessment IN ('authentic','not_authentic','inconclusive')),
  strength           INTEGER CHECK (strength IS NULL OR (strength >= 0 AND strength <= 100)),
  decision_json      TEXT CHECK (decision_json IS NULL OR length(decision_json) <= 12000),
  error              TEXT,
  created_by         TEXT REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (error IS NOT NULL OR assessment IS NOT NULL)
);
CREATE INDEX idx_asi_analyses_request ON asi_analyses(request_id, created_at);
CREATE TRIGGER asi_analyses_no_update BEFORE UPDATE ON asi_analyses BEGIN SELECT RAISE(ABORT, 'asi_analyses is append-only'); END;
