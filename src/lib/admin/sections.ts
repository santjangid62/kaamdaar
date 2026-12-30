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
      { slug: "live-locations", label: "Online Providers", icon: "MapPin" },
      { slug: "cancelled-bookings", label: "Cancelled Bookings", icon: "CircleX" },
      { slug: "cancellation-requests", label: "Cancellation Requests", icon: "ClipboardCheck" },
      { slug: "missed-bookings", label: "Missed Bookings", icon: "CircleX" },
    ],
  },
  {
    section: "Customers",
    items: [
      { slug: "customers", label: "Customers", icon: "User" },
      { slug: "live-customers", label: "Online Customers", icon: "MapPin" },
      { slug: "suspended-accounts", label: "Suspended Accounts", icon: "UserX" },
      { slug: "device-sessions", label: "Logged-in Devices", icon: "Monitor" },
      { slug: "customer-details", label: "Customer Details", icon: "Contact" },
      { slug: "customer-complaints", label: "Customer Complaints", icon: "Headset" },
    ],
  },
  {
    section: "Providers",
    items: [
      { slug: "service-providers", label: "Service Providers", icon: "Wrench" },
      { slug: "provider-details", label: "Provider Details", icon: "IdCard" },
      { slug: "provider-id-cards", label: "Provider ID Cards", icon: "IdCard" },
      { slug: "kyc-queue", label: "KYC Queue", icon: "ClipboardCheck" },
      { slug: "provider-payouts", label: "Provider Payouts", icon: "Banknote" },
      { slug: "provider-payments", label: "Joining Payments", icon: "CreditCard" },
      { slug: "reviews", label: "Reviews", icon: "Star" },
    ],
  },
  {
    section: "Catalogue",
    items: [
      { slug: "categories", label: "Categories", icon: "Grid3X3" },
      { slug: "subcategories", label: "Subcategories", icon: "ListTree" },
      { slug: "services", label: "Services", icon: "Wrench" },
      { slug: "sub-services", label: "Service Details", icon: "List" },
      { slug: "pricing-commission", label: "Pricing & Commission", icon: "Tag" },
      { slug: "catalog-import", label: "Import Catalogue", icon: "FileSpreadsheet" },
    ],
  },
  {
    section: "Finance",
    items: [
      { slug: "payments", label: "Payments", icon: "CreditCard" },
      { slug: "payment-confirmations", label: "Booking Payment Checks", icon: "ShieldCheck" },
      { slug: "invoices", label: "Invoices", icon: "Receipt" },
      { slug: "wallet-transactions", label: "Wallet Transactions", icon: "Wallet" },
      { slug: "commission-revenue", label: "Commission & Revenue", icon: "ChartPie" },
      { slug: "gst-reports", label: "GST Reports", icon: "FileText" },
      { slug: "gst-settings", label: "GST & Tax Settings", icon: "Settings" },
      { slug: "coupons", label: "Coupons", icon: "Tag" },
      { slug: "coupon-ads", label: "Coupon Ads", icon: "ImageIcon" },
    ],
  },
  {
    section: "Content",
    items: [
      { slug: "banners", label: "Banners", icon: "ImageIcon" },
      { slug: "faqs", label: "FAQs", icon: "CircleHelp" },
      { slug: "pages", label: "Pages", icon: "FileText" },
    ],
  },
  {
    section: "Reports & Audit",
    items: [
      { slug: "reports", label: "Reports", icon: "ChartBar" },
      { slug: "insights", label: "Insights", icon: "Lightbulb" },
      { slug: "activity-log", label: "Activity Log", icon: "Activity" },
      { slug: "system-logs", label: "System Logs", icon: "FileText" },
    ],
  },
  {
    section: "Settings",
    items: [
      { slug: "admin-users", label: "Admin Users", icon: "Users" },
      { slug: "roles-permissions", label: "Roles & Permissions", icon: "Shield" },
      { slug: "notifications", label: "Notifications", icon: "Bell" },
      { slug: "system-settings", label: "System Settings", icon: "Settings" },
      { slug: "service-areas", label: "Service Areas", icon: "MapPin" },
      { slug: "test-login", label: "Test Login / OTP", icon: "KeyRound" },
    ],
  },
  {
    section: "Testing",
    items: [{ slug: "booking-test", label: "Dispatch Test", icon: "ClipboardCheck" }],
  },
];

export function navLabelFor(slug: string): string {
  for (const g of NAV) for (const it of g.items) if (it.slug === slug) return it.label;
  return "Dashboard";
}