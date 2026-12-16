UPDATE "consent_records"
SET
  "status" = 'legacy_unverified',
  "notice_text" = 'Imported via CSV without verified buyer opt-in (legacy_unverified). Marketing sends restricted.'
WHERE (
  "source" = 'import'
  OR "channel" = 'csv_import'
  OR EXISTS (
    SELECT 1
    FROM "leads" l
    WHERE l."id" = "consent_records"."lead_id"
      AND l."source" = 'import'
  )
)
AND "status" = 'granted';
