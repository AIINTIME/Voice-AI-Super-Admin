import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "@/app/styles.css";

const automat = localFont({
  src: "../common/fonts/automat-grotesk-latin.woff2",
  weight: "100 900",
  variable: "--font-automat",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const metadata: Metadata = {
  title: "Sign in | Hi & Hello",
  description: "Sign in to your Hi & Hello account.",
  icons: { icon: { url: "/hi-and-hello-logos/icon.png", type: "image/png", sizes: "256x256" } },
};

export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${automat.variable} font-sans`}>{children}</body>
    </html>
  );
}
