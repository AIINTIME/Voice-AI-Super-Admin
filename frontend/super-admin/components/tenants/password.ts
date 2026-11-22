/** The password rules for a new tenant. The form generates a password that meets them. Frontend check only: the server must enforce its own policy. */
export const MIN_PASSWORD_LENGTH = 8;

export interface PasswordCheck {
  id: "length" | "case" | "number" | "symbol";
  label: string;
  ok: boolean;
}

export function passwordChecks(password: string): PasswordCheck[] {
  return [
    { id: "length", label: `${MIN_PASSWORD_LENGTH}+ characters`, ok: password.length >= MIN_PASSWORD_LENGTH },
    { id: "case", label: "Upper and lower case", ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { id: "number", label: "A number", ok: /\d/.test(password) },
    { id: "symbol", label: "A symbol", ok: /[^A-Za-z0-9]/.test(password) },
  ];
}

export const passwordIsStrong = (password: string) => passwordChecks(password).every((c) => c.ok);

const SETS = ["abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*-_=+?"];

/** A random password that meets every rule. Uses the browser's secure random source. */
export function generatePassword(length = 16): string {
  const pick = (max: number) => {
    // Rejection sampling, so no character is more likely than another.
    const limit = Math.floor(0x1_0000_0000 / max) * max;
    const buf = new Uint32Array(1);
    do globalThis.crypto.getRandomValues(buf);
    while (buf[0] >= limit);
    return buf[0] % max;
  };
  const all = SETS.join("");
  const chars = SETS.map((set) => set[pick(set.length)]); // one from each set
  while (chars.length < length) chars.push(all[pick(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
