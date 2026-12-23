"use client";

import Link from "next/link";
import { AtSign, Camera, Heart, MessageCircle, Send } from "lucide-react";
import Year from "./Year";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";

export default function Footer() {
  const { s } = useLang();
  const { settings } = useApp();
  const siteName = settings.site_name?.trim() || "Kaamdaar";
  const tagline = settings.site_tagline?.trim() || s.footer.tagline;
  const description = settings.site_description?.trim() || s.footer.desc;

  const links = [
    { href: "/about", label: s.footer.links.about },
    { href: "/refer", label: s.footer.links.refer },
    { href: "/how-it-works", label: s.nav.howItWorks },
    { href: "/services", label: s.footer.links.services },
    { href: "/help", label: s.footer.links.helpCenter },
    { href: "/terms", label: s.footer.links.terms },
    { href: "/privacy", label: s.footer.links.privacy },
  ];

  const socials = [
    { Icon: MessageCircle, label: "WhatsApp" },
    { Icon: Camera, label: "Instagram" },
    { Icon: AtSign, label: "X" },
    { Icon: Send, label: "Telegram" },
  ];

  return (
    <footer className="mt-16 bg-navy text-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-flame text-lg font-bold text-[#071B30]">
                K
              </span>
              <span className="flex flex-col leading-none">
                <span className="text-[17px] font-bold tracking-tight text-white">{siteName.toUpperCase()}</span>
                <span className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-amber">{tagline}</span>
              </span>
            </Link>
            <p className="mt-4 text-sm leading-6 text-lightblue/80">{description}</p>
            <div className="mt-5 flex gap-2.5">
              {socials.map(({ Icon, label }) => (
                <span
                  key={label}
                  title={label}
                  className="grid h-9 w-9 place-items-center rounded-xl border border-navy-soft bg-navy-700 text-amber transition hover:bg-navy-soft"
                >
                  <Icon className="h-4 w-4" />
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-x-7 gap-y-3 lg:max-w-xl lg:justify-end">
            {links.map((l) => (
              <Link
                key={l.href + l.label}
                href={l.href}
                className="text-sm font-semibold text-white/90 transition hover:text-amber"
              >
                {l.label}
              </Link>
            ))}
            <a
              href="mailto:support@kaamdaar.in"
              className="text-sm font-semibold text-amber transition hover:text-amber-hover"
            >
              support@kaamdaar.in
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-navy-700 pt-5 text-xs text-lightblue/70 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <Year /> Unique IT Solutions. {s.footer.rights}
          </p>
          <p className="flex items-center gap-1.5">
            <span>{s.footer.madeWith}</span>
            <Heart className="h-3.5 w-3.5 fill-flame text-flame" aria-label="love" />
            <span>in India</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
