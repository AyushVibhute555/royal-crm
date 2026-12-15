CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % operations are not allowed', TG_OP;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_logs_append_only_trg ON "audit_logs";--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only_trg
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_mutation();
