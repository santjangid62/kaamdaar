/** Admin: list Providers for ID cards and generate their one-time unique QR. */
import { NextResponse } from "next/server";
import { all, ready } from "../../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../../lib/admin/auth";
import { COLLECTION_PERMISSION, hasPermission } from "../../../../../lib/admin/permissions";
import { ensureProviderQr, providerIdCardNumber, regenerateProviderQr } from "../../../../../server/provider-qr";
import { recordAudit } from "../../../../../server/audit";
import type { Provider } from "../../../../../lib/types";

type ServiceRow = { id: string; name?: string };

async function listProvidersForCards() {
  const [providers, services] = await Promise.all([
    all<Provider>("providers"),
    all<ServiceRow>("services"),
  ]);
  const nameById = new Map(services.map((s) => [s.id, String(s.name ?? s.id)]));
  return providers
    .map((p) => ({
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
      qrIssuedAt: Number(p.qrIssuedAt ?? 0),
      idCardNumber: providerIdCardNumber(p),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, COLLECTION_PERMISSION.providers)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  await ready();
  return NextResponse.json({ providers: await listProvidersForCards() });
}

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, COLLECTION_PERMISSION.providers)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  await ready();
  let body: { providerIds?: string[]; all?: boolean; regenerate?: boolean };
  try {
    body = (await req.json().catch(() => ({}))) as typeof body;
  } catch {
    body = {};
  }
  const providers = await all<Provider>("providers");
  const requested = Array.isArray(body.providerIds)
    ? [...new Set(body.providerIds.map((id) => String(id)).filter(Boolean))]
    : [];
  const targets = body.all
    ? providers
    : providers.filter((p) => requested.includes(p.id));

  const regenerate = body.regenerate === true;
  let generated = 0;
  let skipped = 0;
  const generatedFor: string[] = [];
  for (const provider of targets) {
    if (regenerate) {
      const updated = await regenerateProviderQr(provider.id);
      if (updated) {
        generated += 1;
        generatedFor.push(provider.id);
      }
      continue;
    }
    if (String(provider.qrCode ?? "").trim()) {
      skipped += 1;
      continue;
    }
    const result = await ensureProviderQr(provider.id);
    if (result.created) {
      generated += 1;
      generatedFor.push(provider.id);
    }
  }
  if (generated > 0) {
    await recordAudit({
      action: "updated",
      module: "providers",
      title: regenerate ? "Provider QR codes regenerated" : "Provider QR codes generated",
      description: regenerate
        ? `${generated} Provider QR code(s) regenerated`
        : `${generated} Provider QR code(s) generated`,
      reference: generatedFor.slice(0, 10).join(", "),
    });
  }
  return NextResponse.json({
    generated,
    skipped,
    regenerated: regenerate ? generated : 0,
    providerIds: generatedFor,
    providers: await listProvidersForCards(),
  });
}
