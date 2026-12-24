/** Print-ready batch page for Provider ID cards (single, selected or all). */
export const instant = false;
import { redirect } from "next/navigation";
import { all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";
import { providerIdCardNumber } from "../../../../server/provider-qr";
import ProviderIdCardPrint, { type IdCardData } from "../../../../components/admin/ProviderIdCardPrint";
import type { Provider } from "../../../../lib/types";

type ServiceRow = { id: string; name?: string };

export default async function ProviderIdCardsPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; all?: string }>;
}) {
  if (!(await isAuthed())) redirect("/admin/login");
  await ready();
  const params = await searchParams;
  const allRequested = params.all === "1";
  const ids = String(params.ids ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const [providers, services] = await Promise.all([
    all<Provider>("providers"),
    all<ServiceRow>("services"),
  ]);
  const nameById = new Map(services.map((s) => [s.id, String(s.name ?? s.id)]));
  const rows = providers
    .filter((p) => allRequested || ids.includes(p.id))
    .filter((p) => String(p.qrCode ?? "").trim())
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const cards: IdCardData[] = rows.map((p) => ({
    id: p.id,
    name: p.name || "Provider",
    phone: p.phone || "",
    email: p.email || "",
    emergencyContact: p.emergencyContact || "",
    city: p.city || "",
    profilePhoto: p.profilePhoto || "",
    services: (p.services ?? []).filter(Boolean).map((id) => nameById.get(id) ?? id),
    verified: Boolean(p.verified),
    policeVerified: Boolean(p.policeVerified),
    qrCode: String(p.qrCode ?? ""),
    idCardNumber: providerIdCardNumber(p),
  }));

  return <ProviderIdCardPrint cards={cards} />;
}
