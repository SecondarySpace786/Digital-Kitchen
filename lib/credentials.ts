// Safe to import in the browser and on the server.

export const PIN_LENGTH = 6;

function randomIndex(limit: number): number {
  const buffer = new Uint32Array(1);
  const ceiling = Math.floor(0x1_0000_0000 / limit) * limit;
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= ceiling);
  return buffer[0] % limit;
}

const pick = (alphabet: string) => alphabet[randomIndex(alphabet.length)];

/** Repeated digits and straight runs are the first guesses anyone tries. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  return "01234567890".includes(pin) || "09876543210".includes(pin);
}

export function generatePin(): string {
  let pin: string;
  do pin = Array.from({ length: PIN_LENGTH }, () => pick("0123456789")).join("");
  while (isWeakPin(pin));
  return pin;
}

export const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (v: string) => v.length >= 8 },
  { label: "A lowercase letter", test: (v: string) => /[a-z]/.test(v) },
  { label: "An uppercase letter", test: (v: string) => /[A-Z]/.test(v) },
  { label: "A number", test: (v: string) => /\d/.test(v) },
];

export const isStrongPassword = (value: string) => PASSWORD_RULES.every((rule) => rule.test(value));

export function generatePassword(length = 14): string {
  // Look-alike characters are left out so the password can be read aloud.
  const groups = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%*?"];
  const all = groups.join("");
  const characters = groups.map(pick);
  while (characters.length < length) characters.push(pick(all));
  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [characters[i], characters[j]] = [characters[j], characters[i]];
  }
  return characters.join("");
}
