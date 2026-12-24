"use client";

/** Super Admin console shell — same layout as Admin, full platform control. */
import PanelShell, { type ShellNavGroup } from "../admin/PanelShell";
import { SUPER_ADMIN_NAV } from "../../lib/super-admin/sections";

const SUPER_NAV: ShellNavGroup[] = SUPER_ADMIN_NAV.map((group) => ({
  section: group.section,
  items: group.items.map((item) => ({
    href: item.href,
    label: item.label,
    icon: item.icon,
    highlight: item.highlight,
  })),
}));

export default function SuperAdminShell({ children }: { children: React.ReactNode }) {
  return (
    <PanelShell variant="super" nav={SUPER_NAV} homeHref="/super-admin" logoutUrl="/api/super-admin/logout">
      {children}
    </PanelShell>
  );
}
