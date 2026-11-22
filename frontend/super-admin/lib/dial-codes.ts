// Dial code to country, and the country flag. Used to show a flag beside a masked phone number.

// E.164 dial code → ISO country, longest prefix wins. Only used to decorate a number with a flag.
const DIAL_CODES: Record<string, string> = {
  "1": "US", "7": "RU", "20": "EG", "27": "ZA", "31": "NL", "33": "FR", "34": "ES", "39": "IT", "41": "CH",
  "44": "GB", "45": "DK", "46": "SE", "47": "NO", "49": "DE", "52": "MX", "55": "BR", "60": "MY", "61": "AU",
  "62": "ID", "63": "PH", "64": "NZ", "65": "SG", "66": "TH", "81": "JP", "82": "KR", "84": "VN", "86": "CN",
  "90": "TR", "91": "IN", "92": "PK", "94": "LK", "234": "NG", "254": "KE", "353": "IE", "880": "BD",
  "965": "KW", "966": "SA", "968": "OM", "971": "AE", "973": "BH", "974": "QA", "977": "NP",
};

/** The country a number belongs to, from its leading "+<dial code>". Null when the number has no "+" or the code is unknown. */
export function dialInfoFor(number: string): { iso: string; dialCode: string } | null {
  const digits = number.replace(/[^\d+]/g, "");
  if (!digits.startsWith("+")) return null;
  const rest = digits.slice(1);
  for (const len of [3, 2, 1]) {
    const dialCode = rest.slice(0, len);
    const iso = DIAL_CODES[dialCode];
    if (iso) return { iso, dialCode };
  }
  return null;
}

export function flagForIso(iso: string): string {
  return String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}
