"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Download, Heart, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import Year from "./Year";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";

export default function Footer() {
  const { s } = useLang();
  const [iosOpen, setIosOpen] = useState(false);
  const { settings, categories } = useApp();
  const siteName = settings.site_name?.trim() || "Kaamdaar";
  const tagline = settings.site_tagline?.trim() || s.footer.tagline;
  const description = settings.site_description?.trim() || s.footer.desc;

  const companyLinks = [
    { href: "/about", label: s.footer.links.about },
    { href: "/how-it-works", label: s.nav.howItWorks },
    { href: "/refer", label: s.footer.links.refer },
    { href: "/cities", label: s.footer.links.serviceAreas },
  ];

  const serviceLinks = [
    { href: "/services", label: s.footer.links.services },
    ...categories.slice(0, 4).map((name) => ({ href: "/services", label: name })),
  ];

  const supportLinks = [
    { href: "/help", label: s.footer.links.helpCenter },
    { href: "/dashboard", label: s.footer.links.track },
    { href: "/delete-account", label: s.footer.links.deletion },
    { href: "/provider", label: "Become a Pro" },
  ];

  const legalLinks = [
    { href: "/terms", label: s.footer.links.terms },
    { href: "/privacy", label: s.footer.links.privacy },
  ];

  return (
    <footer className="relative mt-10 overflow-hidden bg-navy text-white">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-7 py-8 md:grid-cols-2 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex flex-col items-start gap-1">
              <Image
                src="/kaamdaar-logo-white.png"
                alt={siteName}
                width={140}
                height={40}
                className="h-8 w-auto object-contain"
                priority
              />
              <span className="text-[10px] font-normal tracking-[0.16em] text-amber-100">{tagline}</span>
            </Link>
            <p className="mt-2.5 max-w-sm text-xs leading-5 text-lightblue">{description}</p>
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-lightblue">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-100" /> Police-verified experts · Jaipur &amp; nearby areas
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <a href="mailto:support@kaamdaar.in" className="inline-flex items-center gap-1.5 text-lightblue transition hover:text-amber-100">
                <Mail className="h-3.5 w-3.5 text-amber-100" /> support@kaamdaar.in
              </a>
              <Link href="/services" className="inline-flex items-center gap-1 text-amber-100 transition hover:text-white">
                Book a service <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-[11px] font-normal uppercase tracking-[0.16em] text-white">Download Kaamdaar app</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href="/downloads/kaamdaar-customer-lan.apk"
                  download
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-100 px-3 py-2 text-xs font-normal text-amber-900 transition hover:bg-amber-200"
                >
                  <Download className="h-4 w-4" /> Android app
                </a>
                <button
                  type="button"
                  onClick={() => setIosOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-normal text-white transition hover:bg-white/10"
                >
                  <Download className="h-4 w-4" /> iOS app
                </button>
              </div>
            </div>

            {iosOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-navy shadow-2xl">
                  <h3 className="text-base font-normal">Coming Soon</h3>
                  <p className="mt-2 text-sm text-slate-600">The iOS app is not available yet. Please use the Android app or the website.</p>
                  <button
                    type="button"
                    onClick={() => setIosOpen(false)}
                    className="mt-4 w-full rounded-lg bg-navy px-3 py-2 text-sm font-normal text-white"
                  >
                    OK
                  </button>
                </div>
              </div>
            )}
          </div>

          <FooterColumn title="Company" links={companyLinks} />
          <FooterColumn title={s.footer.links.services} links={serviceLinks} />
          <FooterColumn title={s.footer.support} links={supportLinks} />
        </div>

        <div className="flex flex-col gap-2 border-t border-white/10 py-4 text-[11px] text-lightblue lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <p>
              © <Year /> Unique IT Solutions. {s.footer.rights}
            </p>
            {legalLinks.map((l) => (
              <Link key={l.href} href={l.href} className="transition hover:text-amber-100">
                {l.label}
              </Link>
            ))}
            <Link href="/help" className="inline-flex items-center gap-1 transition hover:text-amber-100">
              <MessageCircle className="h-3 w-3" /> Help
            </Link>
          </div>
          <p className="flex items-center gap-1.5">
            <span>{s.footer.madeWith}</span>
            <Heart className="h-3 w-3 fill-flame text-flame" aria-label="love" />
            <span>in India</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: Array<{ href: string; label: string }>;
}) {
  return (
    <div className="lg:col-span-2">
      <h3 className="text-[11px] font-normal uppercase tracking-[0.16em] text-white">{title}</h3>
      <ul className="mt-2.5 space-y-1.5 text-[13px]">
        {links.map((l) => (
          <li key={l.href + l.label}>
            <Link
              href={l.href}
              className="inline-flex items-center gap-1.5 text-lightblue transition hover:text-amber-100"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
