/**
 * Sidebar navigation for the Super Admin console. Same shape as the Admin
 * console. Operational pages reuse the Admin sections (the Super Admin
 * session has full access to /admin/*), while Admin accounts and Service
 * Areas live under /super-admin.
 */
export interface SuperNavItem {
  href: string;
  label: string;
  icon: string;
  highlight?: boolean;
}

export interface SuperNavGroup {
  section?: string;
  items: SuperNavItem[];
}

export const SUPER_ADMIN_NAV: SuperNavGroup[] = [
  { items: [{ href: "/super-admin", label: "Dashboard", icon: "LayoutDashboard" }] },
  {
    section: "Business",
    items: [
      { href: "/admin/all-bookings", label: "All Bookings", icon: "List" },
      { href: "/admin/live-bookings", label: "Live Bookings", icon: "Monitor" },
      { href: "/admin/live-locations", label: "Online Providers", icon: "MapPin" },
      { href: "/admin/cancelled-bookings", label: "Cancelled Bookings", icon: "CircleX" },
      { href: "/admin/cancellation-requests", label: "Cancellation Requests", icon: "ClipboardCheck" },
      { href: "/admin/missed-bookings", label: "Missed Bookings", icon: "CircleX" },
    ],
  },
  {
    section: "Users & Providers",
    items: [
      { href: "/admin/customers", label: "Customers", icon: "User" },
      { href: "/admin/live-customers", label: "Online Customers", icon: "MapPin" },
      { href: "/admin/suspended-accounts", label: "Suspended Accounts", icon: "UserX" },
      { href: "/admin/customer-complaints", label: "Customer Complaints", icon: "Headset" },
      { href: "/admin/service-providers", label: "Service Providers", icon: "Wrench" },
      { href: "/admin/kyc-queue", label: "KYC Queue", icon: "ClipboardCheck" },
      { href: "/admin/reviews", label: "Reviews", icon: "Star" },
    ],
  },
  {
    section: "Catalogue & Pricing",
    items: [
      { href: "/admin/categories", label: "Categories", icon: "Grid3X3" },
      { href: "/admin/subcategories", label: "Subcategories", icon: "ListTree" },
      { href: "/admin/services", label: "Services", icon: "Wrench" },
      { href: "/admin/sub-services", label: "Service Details", icon: "List" },
      { href: "/admin/pricing-commission", label: "Pricing & Commission", icon: "Tag" },
      { href: "/admin/catalog-import", label: "Import Catalogue", icon: "FileSpreadsheet" },
    ],
  },
  {
    section: "Finance",
    items: [
      { href: "/admin/payments", label: "Payments", icon: "CreditCard" },
      { href: "/admin/payment-confirmations", label: "Booking Payment Checks", icon: "ShieldCheck" },
      { href: "/admin/invoices", label: "Invoices", icon: "Receipt" },
      { href: "/admin/provider-payouts", label: "Provider Payouts", icon: "Banknote" },
      { href: "/admin/provider-payments", label: "Joining Payments", icon: "CreditCard" },
      { href: "/admin/wallet-transactions", label: "Wallet Transactions", icon: "Wallet" },
      { href: "/admin/commission-revenue", label: "Commission & Revenue", icon: "ChartPie" },
      { href: "/admin/gst-reports", label: "GST Reports", icon: "FileText" },
      { href: "/admin/gst-settings", label: "GST & Tax Settings", icon: "Settings" },
      { href: "/admin/coupons", label: "Coupons", icon: "Tag" },
    ],
  },
  {
    section: "Reports & Audit",
    items: [
      { href: "/admin/reports", label: "Reports", icon: "ChartBar" },
      { href: "/admin/insights", label: "Insights", icon: "Lightbulb" },
      { href: "/admin/activity-log", label: "Activity Log", icon: "Activity" },
      { href: "/admin/system-logs", label: "System Logs", icon: "FileText" },
      { href: "/admin/notifications", label: "Notifications", icon: "Bell" },
    ],
  },
  {
    section: "Platform Control",
    items: [
      { href: "/super-admin/admins", label: "Admin Users", icon: "Users" },
      { href: "/admin/roles-permissions", label: "Roles & Permissions", icon: "Shield" },
      { href: "/super-admin/service-areas", label: "Service Areas", icon: "MapPin" },
      { href: "/admin/banners", label: "Banners", icon: "ImageIcon" },
      { href: "/admin/faqs", label: "FAQs", icon: "CircleHelp" },
      { href: "/admin/pages", label: "Pages", icon: "FileText" },
      { href: "/admin/system-settings", label: "System Settings", icon: "Settings" },
      { href: "/admin/test-login", label: "Test Login / OTP", icon: "KeyRound" },
    ],
  },
];
