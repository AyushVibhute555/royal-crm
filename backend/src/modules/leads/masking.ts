export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) {
    return "••••••";
  }
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  const prefix = local.slice(0, 2);
  const suffix = local.slice(-3);
  return `${prefix}•••••${suffix}`;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) {
    return null;
  }
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return "•••••";
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}•••••@${domain}`;
}
