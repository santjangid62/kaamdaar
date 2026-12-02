/** Generic page for every sidebar section — rows come from the database. */
import { notFound } from "next/navigation";
import SectionClient from "../../../../components/admin/SectionClient";
import ProviderPaymentsClient from "../../../../components/admin/ProviderPaymentsClient";
import BookingPaymentConfirmationsClient from "../../../../components/admin/BookingPaymentConfirmationsClient";
import CustomerComplaintsClient from "../../../../components/admin/CustomerComplaintsClient";
import { buildSection } from "../../../../server/sections";
import GstReportsClient from "../../../../components/admin/GstReportsClient";
import GstSettingsClient from "../../../../components/admin/GstSettingsClient";
import InvoicesClient from "../../../../components/admin/InvoicesClient";

export const instant = false;

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section === "invoices") return <InvoicesClient />;
  if (section === "gst-settings") return <GstSettingsClient />;
  if (section === "gst-reports") return <GstReportsClient />;
  if (section === "provider-payments") return <ProviderPaymentsClient />;
  if (section === "payment-confirmations") return <BookingPaymentConfirmationsClient />;
  if (section === "customer-complaints") return <CustomerComplaintsClient />;
  const def = await buildSection(section);
  if (!def) notFound();
  return <SectionClient def={def} />;
}
