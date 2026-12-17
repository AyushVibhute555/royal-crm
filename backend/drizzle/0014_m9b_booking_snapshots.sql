ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "company_name_snapshot" text,
  ADD COLUMN IF NOT EXISTS "rera_line_snapshot" text,
  ADD COLUMN IF NOT EXISTS "terms_version_snapshot" text,
  ADD COLUMN IF NOT EXISTS "terms_hash_snapshot" text,
  ADD COLUMN IF NOT EXISTS "terms_notice_snapshot" text,
  ADD COLUMN IF NOT EXISTS "terms_clauses_snapshot" jsonb;
