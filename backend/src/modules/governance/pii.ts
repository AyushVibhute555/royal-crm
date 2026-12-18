export const SAFE_REFERENCE_REGEX = /^[A-Za-z0-9/_-]+$/;

const EMAIL_LIKE_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PLUS_PHONE_REGEX = /\+\d[\d\s()-]{6,17}\d/;
const STANDALONE_DIGIT_RUN_REGEX = /(?<![A-Za-z0-9])\d[\d\s-]{8,17}\d(?![A-Za-z0-9])/g;
const ISO_DATE_LIKE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function containsPhoneOrEmail(value: string): boolean {
  if (EMAIL_LIKE_REGEX.test(value)) {
    return true;
  }
  if (PLUS_PHONE_REGEX.test(value)) {
    return true;
  }
  const matches = value.match(STANDALONE_DIGIT_RUN_REGEX);
  if (!matches) {
    return false;
  }
  for (const raw of matches) {
    const trimmed = raw.trim();
    if (ISO_DATE_LIKE_REGEX.test(trimmed)) {
      continue;
    }
    const digitsOnly = trimmed.replace(/[\s-]/g, "");
    if (digitsOnly.length >= 10 && digitsOnly.length <= 15) {
      return true;
    }
  }
  return false;
}

export function safeFreeTextReason(value: string): boolean {
  return value.trim().length > 0 && !containsPhoneOrEmail(value);
}

export function safeOptionalFreeText(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim().length === 0) {
    return true;
  }
  return !containsPhoneOrEmail(value);
}

export function isSafeReferenceNo(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length >= 2 &&
    trimmed.length <= 100 &&
    SAFE_REFERENCE_REGEX.test(trimmed) &&
    !containsPhoneOrEmail(trimmed)
  );
}
