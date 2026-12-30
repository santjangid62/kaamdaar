import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import { AppProvider } from "../components/AppProvider";
import { LangProvider } from "../lib/i18n";
import ConsentNotice from "../components/ConsentNotice";
import LocationNotice from "../components/LocationNotice";
import PermissionGate from "../components/PermissionGate";
import Assistant from "../components/Assistant";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import SiteOnly from "../components/SiteOnly";

// Fonts are self-hosted in src/app/fonts so the app builds and runs
// without a request to fonts.gstatic.com.
const notoSans = localFont({
  variable: "--font-noto-sans",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
  src: [
    { path: "./fonts/noto-sans-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/noto-sans-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/noto-sans-latin-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/noto-sans-latin-700.woff2", weight: "700", style: "normal" },
  ],
});

const notoDevanagari = localFont({
  variable: "--font-noto-devanagari",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
  src: [
    { path: "./fonts/noto-sans-devanagari-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/noto-sans-devanagari-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/noto-sans-devanagari-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/noto-sans-devanagari-700.woff2", weight: "700", style: "normal" },
  ],
});

const jetbrainsMono = localFont({
  variable: "--font-jetbrains-mono",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
  src: [
    { path: "./fonts/jetbrains-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/jetbrains-mono-latin-700.woff2", weight: "700", style: "normal" },
  ],
});

export const metadata: Metadata = {
  title: {
    default: "Kaamdaar — Har Kaam Turant | Trusted house help in minutes",
    template: "%s | Kaamdaar",
  },
  description:
    "Kaamdaar — book trained house help in minutes. Cleaning, laundry, kitchen prep, hourly help and more. Instant, scheduled and recurring bookings.",
  keywords: ["Kaamdaar", "Har Kaam Turant", "house help", "cleaning services", "home services India"],
  manifest: "/manifest.webmanifest",
  icons: { icon: "/kaamdaar-icon.png", apple: "/kaamdaar-icon.png" },
  appleWebApp: { capable: true, title: "Kaamdaar", statusBarStyle: "default" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoDevanagari.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-offwhite text-slate-700">
        <AppProvider>
          <LangProvider>
            <Suspense fallback={null}>
              <PermissionGate />
              <LocationNotice />
            </Suspense>
            <Suspense fallback={<Navbar />}>
              <SiteOnly>
                <Navbar />
              </SiteOnly>
            </Suspense>
            <main className="flex-1">{children}</main>
            <Suspense fallback={<Footer />}>
              <SiteOnly>
                <Footer />
                <ConsentNotice />
                <Assistant />
              </SiteOnly>
            </Suspense>
          </LangProvider>
        </AppProvider>
        {/* Firebase Phone Auth reCAPTCHA mount point */}
        <div id="kaamdaar-recaptcha" />
      </body>
    </html>
  );
}
