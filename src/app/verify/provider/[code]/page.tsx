/** Public Provider verification page opened by scanning the ID card QR. */
export const instant = false;
import Link from "next/link";
import { BadgeCheck, MapPin, Phone, ShieldCheck, Wrench } from "lucide-react";
import { all, ready } from "../../../../server/db";
import type { Provider } from "../../../../lib/types";

type ServiceRow = { id: string; name?: string };

export default async function VerifyProviderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const token = decodeURIComponent(code).trim();
  await ready();
  const [providers, services] = await Promise.all([
    all<Provider>("providers"),
    all<ServiceRow>("services"),
  ]);
  const provider = providers.find((row) => String(row.qrCode ?? "") === token);

  if (!provider) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-12">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-normal text-slate-900">Provider not found</h1>
          <p className="mt-2 text-sm text-slate-600">
            This QR code is not linked to any Kaamdaar Provider. Please check the ID card again.
          </p>
          <Link href="/" className="mt-5 inline-flex rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-normal text-white">
            Go to Kaamdaar
          </Link>
        </div>
      </main>
    );
  }

  const serviceName = new Map(services.map((s) => [s.id, String(s.name ?? s.id)]));
  const providerServices = (provider.services ?? []).filter(Boolean).map((id) => serviceName.get(id) ?? id);
  const areas = String(provider.city ?? "").trim() || "Jaipur";

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-lg">
        <div className="flex items-center justify-between bg-navy px-6 py-4">
          <div>
            <p className="text-[10px] font-normal uppercase tracking-[0.22em] text-amber">Kaamdaar</p>
            <h1 className="text-lg font-normal text-white">Provider Verification</h1>
          </div>
          <BadgeCheck className="h-8 w-8 text-amber" />
        </div>

        <div className="p-6">
          <div className="flex items-center gap-4">
            {provider.profilePhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={provider.profilePhoto}
                alt={provider.name}
                className="h-20 w-20 rounded-2xl border border-slate-200 object-cover"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-2xl bg-slate-100 text-2xl text-slate-500">
                {String(provider.name ?? "P").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-xl font-normal text-slate-900">{provider.name}</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                ID: KMD-PRO-{provider.id.replace(/[^A-Za-z0-9]/g, "").slice(-6).toUpperCase()}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-normal ${provider.verified ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                  {provider.verified ? "Verified" : "Not verified"}
                </span>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-normal ${provider.policeVerified ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>
                  {provider.policeVerified ? "Police verified" : "Police verification pending"}
                </span>
              </div>
            </div>
          </div>

          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div>
                <dt className="text-xs text-slate-500">Mobile number</dt>
                <dd className="font-normal text-slate-900">{provider.phone || "—"}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div>
                <dt className="text-xs text-slate-500">Email</dt>
                <dd className="break-all font-normal text-slate-900">{provider.email || "—"}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
              <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div>
                <dt className="text-xs text-slate-500">Services</dt>
                <dd className="font-normal text-slate-900">{providerServices.length ? providerServices.join(", ") : "—"}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div>
                <dt className="text-xs text-slate-500">Service area</dt>
                <dd className="font-normal text-slate-900">{areas}</dd>
              </div>
            </div>
          </dl>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Verified by Kaamdaar · Official Provider QR
          </p>
        </div>
      </div>
    </main>
  );
}
