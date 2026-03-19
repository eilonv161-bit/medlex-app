-- MEDLEX official knowledge schema (PostgreSQL + pgvector)
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS official_sources (
  id TEXT PRIMARY KEY,
  source_org TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  page_type TEXT NOT NULL,
  audience TEXT,
  body_system TEXT,
  injury_type TEXT,
  benefit_type TEXT,
  form_number TEXT,
  required_documents JSONB DEFAULT '[]'::jsonb,
  digital_action_available BOOLEAN DEFAULT FALSE,
  last_checked_at TIMESTAMPTZ NOT NULL,
  official_only BOOLEAN DEFAULT TRUE,
  raw_text TEXT NOT NULL,
  summary_he TEXT
);

CREATE TABLE IF NOT EXISTS official_source_chunks (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES official_sources(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  heading TEXT,
  chunk_text TEXT NOT NULL,
  embedding VECTOR(256) NOT NULL,
  UNIQUE (source_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS knowledge_tags (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES official_sources(id) ON DELETE CASCADE,
  tag_type TEXT NOT NULL,
  tag_value TEXT NOT NULL,
  UNIQUE (source_id, tag_type, tag_value)
);

CREATE INDEX IF NOT EXISTS idx_official_sources_page_type ON official_sources(page_type);
CREATE INDEX IF NOT EXISTS idx_official_sources_source_org ON official_sources(source_org);
CREATE INDEX IF NOT EXISTS idx_official_sources_injury_type ON official_sources(injury_type);
CREATE INDEX IF NOT EXISTS idx_official_sources_benefit_type ON official_sources(benefit_type);
CREATE INDEX IF NOT EXISTS idx_official_source_chunks_source ON official_source_chunks(source_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_tags_type_value ON knowledge_tags(tag_type, tag_value);

CREATE INDEX IF NOT EXISTS idx_official_source_chunks_embedding
  ON official_source_chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

