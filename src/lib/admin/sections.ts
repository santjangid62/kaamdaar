/**
 * Sidebar navigation registry for the Admin Dashboard — client-safe (no
 * server imports): AdminShell renders this, and the server section builder
 * ([src/server/sections.ts](src/server/sections.ts)) reuses the Column type.
 * Actual per-section data now comes from the database at request time.
 */

export type { Column, SectionDef, Field } from "./types";

export interface NavItem {
  slug: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  section?: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { items: [{ slug: "", label: "Dashboard", icon: "LayoutDashboard" }] },
  {
    section: "Bookings",
    items: [
      { slug: "all-bookings", label: "All Bookings", icon: "List" },
      { slug: "live-bookings", label: "Live Bookings", icon: "Monitor" },
      { slug: "live-locations", label: "Live Locations", icon: "MapPin" },
      { slug: "cancelled-bookings", label: "Cancelled Bookings", icon: "CircleX" },
      { slug: "cancellation-requests", label: "Cancellation Requests", icon: "ClipboardCheck" },
    ],
  },
  {
    section: "System & Audit",
    items: [
      { slug: "system-logs", label: "System Logs", icon: "FileText" },
      { slug: "test-login", label: "Test Login / OTP", icon: "ShieldCheck" },
    ],
  },
  {
    section: "Customers",
    items: [
      { slug: "customers", label: "Customers", icon: "User" },
      { slug: "customer-details", label: "Customer Details", icon: "Contact" },
      { slug: "customer-complaints", label: "Customer Complaints", icon: "Headset" },
    ],
  },
  {
    section: "Providers",
    items: [
      { slug: "service-providers", label: "Service Providers", icon: "Wrench" },
      { slug: "provider-details", label: "Provider Details", icon: "IdCard" },
      { slug: "kyc-queue", label: "KYC Queue", icon: "ClipboardCheck" },
      { slug: "provider-payouts", label: "Provider Payouts", icon: "Banknote" },
      { slug: "provider-payments", label: "Provider Payments", icon: "Wallet" },
    ],
  },
];
