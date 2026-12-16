/** The languages of the language menu: English, Hindi and Bengali. The key "en-US" is kept for English because it is what the browser stored before. A stored language that is not listed here is ignored and English is used. */
export const locales = ["en-US", "hi", "bn"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en-US";

export const localeLabels: Record<Locale, string> = {
  "en-US": "English",
  hi: "Hindi",
  bn: "Bengali",
};

export const languageOptions = locales.map((value) => ({
  value,
  label: localeLabels[value],
}));
