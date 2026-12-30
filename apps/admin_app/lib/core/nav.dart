import 'package:flutter/material.dart';

class NavItem {
  final String slug;
  final String label;
  const NavItem(this.slug, this.label);
}

class NavGroup {
  final String? section;
  final List<NavItem> items;
  const NavGroup(this.section, this.items);
}

const List<NavGroup> adminNav = [
  NavGroup(null, [NavItem('', 'Dashboard')]),
  NavGroup('Bookings', [
    NavItem('all-bookings', 'All Bookings'),
    NavItem('live-bookings', 'Live Bookings'),
    NavItem('live-locations', 'Online Providers'),
    NavItem('cancelled-bookings', 'Cancelled Bookings'),
    NavItem('cancellation-requests', 'Cancellation Requests'),
    NavItem('missed-bookings', 'Missed Bookings'),
  ]),
  NavGroup('Customers', [
    NavItem('customers', 'Customers'),
    NavItem('live-customers', 'Online Customers'),
    NavItem('suspended-accounts', 'Suspended Accounts'),
    NavItem('device-sessions', 'Logged-in Devices'),
    NavItem('customer-details', 'Customer Details'),
    NavItem('customer-complaints', 'Customer Complaints'),
  ]),
  NavGroup('Providers', [
    NavItem('service-providers', 'Service Providers'),
    NavItem('provider-details', 'Provider Details'),
    NavItem('provider-id-cards', 'Provider ID Cards'),
    NavItem('kyc-queue', 'KYC Queue'),
    NavItem('provider-payouts', 'Provider Payouts'),
    NavItem('provider-payments', 'Joining Payments'),
    NavItem('reviews', 'Reviews'),
  ]),
  NavGroup('Catalogue', [
    NavItem('categories', 'Categories'),
    NavItem('subcategories', 'Subcategories'),
    NavItem('services', 'Services'),
    NavItem('sub-services', 'Service Details'),
    NavItem('pricing-commission', 'Pricing & Commission'),
    NavItem('catalog-import', 'Import Catalogue'),
  ]),
  NavGroup('Finance', [
    NavItem('payments', 'Payments'),
    NavItem('payment-confirmations', 'Booking Payment Checks'),
    NavItem('invoices', 'Invoices'),
    NavItem('wallet-transactions', 'Wallet Transactions'),
    NavItem('commission-revenue', 'Commission & Revenue'),
    NavItem('gst-reports', 'GST Reports'),
    NavItem('gst-settings', 'GST & Tax Settings'),
    NavItem('coupons', 'Coupons'),
    NavItem('coupon-ads', 'Coupon Ads'),
  ]),
  NavGroup('Content', [
    NavItem('banners', 'Banners'),
    NavItem('faqs', 'FAQs'),
    NavItem('pages', 'Pages'),
  ]),
  NavGroup('Reports & Audit', [
    NavItem('reports', 'Reports'),
    NavItem('insights', 'Insights'),
    NavItem('activity-log', 'Activity Log'),
    NavItem('system-logs', 'System Logs'),
  ]),
  NavGroup('Settings', [
    NavItem('admin-users', 'Admin Users'),
    NavItem('roles-permissions', 'Roles & Permissions'),
    NavItem('notifications', 'Notifications'),
    NavItem('system-settings', 'System Settings'),
    NavItem('service-areas', 'Service Areas'),
    NavItem('test-login', 'Test Login / OTP'),
  ]),
  NavGroup('Testing', [NavItem('booking-test', 'Dispatch Test')]),
];

IconData iconFor(String slug) {
  switch (slug) {
    case '':
      return Icons.dashboard_outlined;
    case 'all-bookings':
    case 'live-bookings':
      return Icons.list_alt_outlined;
    case 'live-locations':
    case 'live-customers':
      return Icons.location_on_outlined;
    case 'customers':
      return Icons.people_outline;
    case 'service-providers':
      return Icons.handyman_outlined;
    case 'categories':
    case 'subcategories':
      return Icons.category_outlined;
    case 'services':
    case 'sub-services':
      return Icons.miscellaneous_services_outlined;
    case 'payments':
    case 'invoices':
      return Icons.payments_outlined;
    case 'coupons':
      return Icons.local_offer_outlined;
    case 'banners':
      return Icons.image_outlined;
    case 'reports':
      return Icons.bar_chart_outlined;
    case 'activity-log':
    case 'system-logs':
      return Icons.history_outlined;
    case 'admin-users':
      return Icons.admin_panel_settings_outlined;
    case 'notifications':
      return Icons.notifications_outlined;
    case 'service-areas':
      return Icons.map_outlined;
    default:
      return Icons.circle_outlined;
  }
}