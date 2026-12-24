/** Generic page for every sidebar section — rows come from the database. */
import { notFound } from "next/navigation";
import { connection } from "next/server";
import SectionClient from "../../../../components/admin/SectionClient";
import ProviderPaymentsClient from "../../../../components/admin/ProviderPaymentsClient";
import BookingPaymentConfirmationsClient from "../../../../components/admin/BookingPaymentConfirmationsClient";
import CustomerComplaintsClient from "../../../../components/admin/CustomerComplaintsClient";
import ProviderIdCardsClient from "../../../../components/admin/ProviderIdCardsClient";
import { buildSection } from "../../../../server/sections";

export const instant = false;

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  await connection();
  const { section } = await params;
  if (section === "provider-payments") return <ProviderPaymentsClient />;
  if (section === "payment-confirmations") return <BookingPaymentConfirmationsClient />;
  if (section === "customer-complaints") return <CustomerComplaintsClient />;
  if (section === "provider-id-cards") return <ProviderIdCardsClient />;
  const def = await buildSection(section);
  if (!def) notFound();
  return <SectionClient def={def} />;
}
