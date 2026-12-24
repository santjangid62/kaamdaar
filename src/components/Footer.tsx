"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Heart, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import Year from "./Year";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";

export default function Footer() {
  const { s } = useLang();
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
              <span className="text-[10px] font-normal tracking-[0.16em] text-amber">{tagline}</span>
            </Link>
            <p className="mt-2.5 max-w-sm text-xs leading-5 text-lightblue/80">{description}</p>
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-lightblue/80">
              <ShieldCheck className="h-3.5 w-3.5 text-amber" /> Police-verified experts · Jaipur &amp; nearby areas
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <a href="mailto:support@kaamdaar.in" className="inline-flex items-center gap-1.5 text-lightblue/85 transition hover:text-amber">
                <Mail className="h-3.5 w-3.5 text-amber" /> support@kaamdaar.in
              </a>
              <Link href="/services" className="inline-flex items-center gap-1 text-amber transition hover:text-amber-hover">
                Book a service <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <FooterColumn title="Company" links={companyLinks} />
          <FooterColumn title={s.footer.links.services} links={serviceLinks} />
          <FooterColumn title={s.footer.support} links={supportLinks} />
        </div>

        <div className="flex flex-col gap-2 border-t border-white/10 py-4 text-[11px] text-lightblue/70 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <p>
              © <Year /> Unique IT Solutions. {s.footer.rights}
            </p>
            {legalLinks.map((l) => (
              <Link key={l.href} href={l.href} className="transition hover:text-amber">
                {l.label}
              </Link>
            ))}
            <Link href="/help" className="inline-flex items-center gap-1 transition hover:text-amber">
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
      <h3 className="text-[11px] font-normal uppercase tracking-[0.16em] text-white/70">{title}</h3>
      <ul className="mt-2.5 space-y-1.5 text-[13px]">
        {links.map((l) => (
          <li key={l.href + l.label}>
            <Link
              href={l.href}
              className="inline-flex items-center gap-1.5 text-lightblue/85 transition hover:text-amber"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
