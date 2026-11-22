import type { Metadata } from "next";
import localFont from "next/font/local";
import "@/super-admin/styles.css";
import { LanguageProvider } from "@/super-admin/lib/i18n/language-provider";

// The site font (Automat Grotesk), self-hosted, so no network access is needed at build time.
const automat = localFont({
  src: "../super-admin/fonts/AutomatGrotesk-latin.woff2",
  weight: "100 900",
  variable: "--font-automat",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const metadata: Metadata = {
  title: "Hi & Hello | Super Admin",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className={`${automat.variable} font-sans`}>
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
