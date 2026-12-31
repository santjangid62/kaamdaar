import type { Metadata, Viewport } from "next";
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
import JsonLd from "../components/JsonLd";
import { SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_URL, organizationGraph, socialMeta } from "../lib/seo";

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
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: {
    default: "Kaamdaar — Har Kaam Turant | Trusted home services in minutes",
    template: "%s | Kaamdaar",
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "Home Services",
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/kaamdaar-icon.png", apple: "/kaamdaar-icon.png" },
  appleWebApp: { capable: true, title: "Kaamdaar", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  ...socialMeta({
    title: "Kaamdaar — Har Kaam Turant | Trusted home services in minutes",
    description: SITE_DESCRIPTION,
    path: "/",
  }),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#001C3C",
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
        {/* Organization + WebSite structured data for search and AI answer engines */}
        <JsonLd data={organizationGraph()} />
        {/* Firebase Phone Auth reCAPTCHA mount point */}
        <div id="kaamdaar-recaptcha" />
      </body>
    </html>
  );
}
