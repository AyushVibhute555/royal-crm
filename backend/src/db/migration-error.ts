const CONN_URI_REGEX = /postgres(?:ql)?:\/\/[^\s'"]+/gi;

function sanitizeSecretStrings(text: string): string {
  return text.replace(CONN_URI_REGEX, "postgresql://***REDACTED***");
}

/**
 * Extracts PostgreSQL error code and message from `error` or `error.cause`
 * without ever exposing database connection strings or credentials.
 */
export function formatMigrationError(error: unknown): string {
  if (!error || typeof error !== "object") {
    return sanitizeSecretStrings(String(error ?? "Unknown migration error"));
  }

  const errObj = error as {
    message?: unknown;
    code?: unknown;
    detail?: unknown;
    cause?: unknown;
  };

  const cause =
    errObj.cause && typeof errObj.cause === "object"
      ? (errObj.cause as {
          code?: unknown;
          message?: unknown;
          detail?: unknown;
          constraint?: unknown;
        })
      : null;

  const pgCode =
    typeof cause?.code === "string"
      ? cause.code
      : typeof errObj.code === "string"
        ? errObj.code
        : null;

  const pgMsg =
    typeof cause?.message === "string"
      ? cause.message
      : typeof errObj.message === "string"
        ? errObj.message
        : "Migration failed";

  const detail =
    typeof cause?.detail === "string"
      ? cause.detail
      : typeof errObj.detail === "string"
        ? errObj.detail
        : null;

  const parts: string[] = [];
  if (pgCode) {
    parts.push(`PostgreSQL [${pgCode}]`);
  }
  parts.push(sanitizeSecretStrings(pgMsg));
  if (detail) {
    parts.push(`(${sanitizeSecretStrings(detail)})`);
  }

  return parts.join(": ");
}
