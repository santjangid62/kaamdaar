"use client";

/** Admin console shell — navigation comes from the admin section registry. */
import PanelShell, { type ShellNavGroup } from "./PanelShell";
import { NAV } from "../../lib/admin/sections";
import { SLUG_PERMISSION } from "../../lib/admin/permissions";

const ADMIN_NAV: ShellNavGroup[] = NAV.map((group) => ({
  section: group.section,
  items: group.items.map((item) => ({
    href: item.slug ? `/admin/${item.slug}` : "/admin",
    label: item.label,
    icon: item.icon,
    permission: SLUG_PERMISSION[item.slug],
    highlight: item.slug === "booking-test",
  })),
}));

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <PanelShell variant="admin" nav={ADMIN_NAV} homeHref="/admin" logoutUrl="/api/admin/logout">
      {children}
    </PanelShell>
  );
}
