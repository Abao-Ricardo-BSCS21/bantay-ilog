/** Philippine mobile numbers: +639XXXXXXXXX (12 digits after +) */
const PH_MOBILE = /^\+639\d{9}$/;

export function normalizePhilippinePhone(raw: string): string | null {
  const trimmed = raw.trim().replace(/[\s\-()]/g, "");

  if (PH_MOBILE.test(trimmed)) return trimmed;

  if (/^09\d{9}$/.test(trimmed)) {
    return `+63${trimmed.slice(1)}`;
  }

  if (/^639\d{9}$/.test(trimmed)) {
    return `+${trimmed}`;
  }

  return null;
}

export function isValidPhilippinePhone(raw: string): boolean {
  return normalizePhilippinePhone(raw) !== null;
}
