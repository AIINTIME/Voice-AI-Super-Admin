import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import localFont from "next/font/local";
import "@/app/styles.css";
import { LanguageProvider } from "@/app/common/lib/i18n/language-provider";
import { SuperAdminLayout } from "@/app/components/super-admin-layout";

// The site font (Automat Grotesk), self-hosted, so no network access is needed at build time.
const automat = localFont({
  src: "./fonts/automat-grotesk-latin.woff2",
  weight: "100 900",
  variable: "--font-automat",
  display: "swap",
  adjustFontFallback: "Arial",
});

// Lora (SIL Open Font License), self-hosted. Used for the name on the Profile card only.
const lora = localFont({
  src: "./fonts/lora-600.ttf",
  weight: "600",
  variable: "--font-lora",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: "Hi & Hello | Super Admin",
  icons: {
    icon: { url: "/hi-and-hello-logos/icon.png", type: "image/png", sizes: "256x256" },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // Browser extensions can add attributes to <html> before React hydrates.
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${automat.variable} ${lora.variable} font-sans`}>
        <Suspense fallback={null}>
          <LanguageProvider>
            <SuperAdminLayout>{children}</SuperAdminLayout>
          </LanguageProvider>
        </Suspense>
      </body>
    </html>
  );
}
