export const DEFAULT_EMAIL_DOMAIN = "gmail.com";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Turns what was typed into a full address: a bare username gets the default domain. */
export function resolveEmail(raw: string): string {
  const value = raw.trim();
  if (!value || value.includes("@")) return value;
  return `${value}@${DEFAULT_EMAIL_DOMAIN}`;
}

export function getEmailError(raw: string, required = false): string | null {
  const value = raw.trim();
  if (!value) return required ? "Enter an email address." : null;

  const typedDomainWithoutAt =
    !value.includes("@") && value.toLowerCase().endsWith(DEFAULT_EMAIL_DOMAIN);
  if (typedDomainWithoutAt || !EMAIL_PATTERN.test(resolveEmail(value))) {
    return "Enter a valid email address or just your Gmail username.";
  }
  return null;
}
