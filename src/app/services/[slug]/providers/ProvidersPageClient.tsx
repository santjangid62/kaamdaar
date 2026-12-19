"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  BellRing,
  Briefcase,
  CheckCircle2,
  Crown,
  Loader2,
  Navigation,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { useApp } from "../../../../components/AppProvider";
import DispatchMap, { type MapProviderMarker } from "../../../../components/DispatchMap";
import LocationButton from "../../../../components/LocationButton";
import { fill, useLang, useServiceLabels } from "../../../../lib/i18n";
import {
  trackBookingCheckoutOpened,
  trackServiceProvidersViewed,
} from "../../../../lib/analytics";
import { browserLocation, formatDistance, reverseGeocode } from "../../../../lib/geo";
import AddressFields, { emptyValue, isTempAddressComplete, type AddressFormValue } from "../../../../components/AddressFields";
import { etaMinutes } from "../../../../lib/dispatch";
import { WIDE_RING_KM } from "../../../../lib/match";
import type { NearbyProvider } from "../../../../lib/providers";
import { createBooking, listAddresses, listBookings, updateBooking } from "../../../../lib/store";
import { providerTierOf } from "../../../../lib/pricing";
import type {
  Address,
  Booking,
  GeoPoint,
  Provider,
  ProviderProfile,
  Service,
  TierPreference,
} from "../../../../lib/types";

type Phase = "idle" | "searching" | "found" | "failed";

/** A Pro who accepted can sit outside the rendered ring snapshot — rebuild the
 *  card from the profile frozen into the booking. */
function fromProfile(profile?: ProviderProfile): NearbyProvider | null {
  if (!profile) return null;
  const provider: Provider = {
    id: profile.id,
    name: profile.name,
    services: [],
    lat: 0,
    lng: 0,
    city: "",
    rating: profile.rating,
    jobs: profile.jobs,
    experience: profile.experience,
    verified: profile.verified,
    policeVerified: profile.policeVerified,
    hourlyRate: profile.hourlyRate,
    reviewCount: profile.reviewCount,
    reviews: profile.reviews,
  };
  return { provider, distanceKm: profile.distanceKm };
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function ProvidersFlow() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const slug = params.slug;
  const { location, user, locating, services, catalogReady, refreshUser } = useApp();
  const profileComplete = !!user?.firstName?.trim();
  const service = services.find((x) => x.id === slug) ?? null;
  const isOnline = service?.deliveryMode === "online";
  const { s } = useLang();
  const labels = useServiceLabels();

  const dateParam = search.get("date");
  const timeParam = search.get("time");
  // A Regular/Premium choice made on the service page carries into this page
  // and into the booking, so only that tier's Pros are notified.
  const tierParam = search.get("tier");

  const [phase, setPhase] = useState<Phase>("idle");
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [foundIdx, setFoundIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [serviceAreaError, setServiceAreaError] = useState<string | null>(null);
  const [matchInfo, setMatchInfo] = useState<{ radiusKm: number; ring: "near" | "wide" | "none" }>({
    radiusKm: WIDE_RING_KM,
    ring: "none",
  });
  const [matchLoading, setMatchLoading] = useState(true);
  const [dispatchProgress, setDispatchProgress] = useState({ ringKm: 0, totalNotified: 0, currentNotified: 0, deadlineAt: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [accepted, setAccepted] = useState<NearbyProvider | null>(null);
  const [selectedSubServiceIds, setSelectedSubServiceIds] = useState<string[]>([]);
  const [bookingNotes, setBookingNotes] = useState("");
  const [tierFilter, setTierFilter] = useState<TierPreference>(
    tierParam === "premium" ? "premium" : tierParam === "regular" ? "regular" : "both",
  );
  const [couponCode, setCouponCode] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [couponName, setCouponName] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponMessage, setCouponMessage] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [gst, setGst] = useState({ enabled: true, gstRate: 5, cgstRate: 2.5, sgstRate: 2.5 });
  const [couponsAvailable, setCouponsAvailable] = useState<Array<{ code: string; name: string; discount: number }>>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [useTempAddress, setUseTempAddress] = useState(false);
  const [tempAddressValue, setTempAddressValue] = useState<AddressFormValue>({ ...emptyValue });

  useEffect(() => {
    if (!user) return;
    void listAddresses(user.id).then((list) => {
      setAddresses(list);
      const def = list.find((a) => a.isDefault) ?? list[0];
      if (def) setSelectedAddressId(def.id);
    });
  }, [user]);

  const selectedSavedAddress = addresses.find((a) => a.id === selectedAddressId) ?? null;
  const selectedAddress: Address | null = useTempAddress
    ? {
        id: "temp",
        label: tempAddressValue.label || "Relative",
        line1: tempAddressValue.line1.trim(),
        line2: tempAddressValue.line2.trim(),
        city: tempAddressValue.city.trim(),
        pincode: tempAddressValue.pincode,
        lat: tempAddressValue.lat,
        lng: tempAddressValue.lng,
        state: tempAddressValue.state,
        area: tempAddressValue.area,
        isDefault: false,
      }
    : selectedSavedAddress;
  const center = useMemo<GeoPoint | null>(() => {
    if (selectedAddress?.lat != null && selectedAddress?.lng != null) {
      return { lat: selectedAddress.lat, lng: selectedAddress.lng };
    }
    return location ? { lat: location.lat, lng: location.lng } : null;
  }, [selectedAddress, location]);

  useEffect(() => {
    if (phase !== "searching") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const SERVICE_AREA_MESSAGE =
    "Our Services are not available in your Area right now. Sorry, we will be back here soon.";

  // Central service-area check for the selected address / current location.
  useEffect(() => {
    if (isOnline || !center) {
      setServiceAreaError(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/service-areas?lat=${center.lat}&lng=${center.lng}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({})) as { available?: boolean; message?: string };
        if (!cancelled) setServiceAreaError(data.available === false ? (data.message || SERVICE_AREA_MESSAGE) : null);
      } catch {
        // Keep the previous status on a transient lookup failure.
      }
    })();
    return () => { cancelled = true; };
  }, [center, isOnline]);

  // Who gets this request is a backend decision: everyone serving it inside
  // the 3 km ring, widened to 5 km when that ring is empty, ranked by
  // distance/rating/reviews/experience. This page only renders the result.
  const [results, setResults] = useState<NearbyProvider[]>([]);
  useEffect(() => {
    if (!service || (!isOnline && !center)) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          isOnline
            ? `/api/providers?serviceId=${encodeURIComponent(service.id)}`
            : `/api/providers?serviceId=${encodeURIComponent(service.id)}&lat=${center!.lat}&lng=${center!.lng}`,
        );
        if (!res.ok) throw new Error(`match ${res.status}`);
        const data = (await res.json()) as {
          providers?: NearbyProvider[];
          radiusKm?: number;
          ring?: "near" | "wide" | "none";
        };
        if (cancelled) return;
        setResults(data.providers ?? []);
        setMatchInfo({
          radiusKm: data.radiusKm ?? WIDE_RING_KM,
          ring: data.ring ?? "none",
        });
      } catch {
        // Keep the last good ring: a transient read error must never look like
        // "0 Pros nearby" and contradict a Pro who just accepted.
        if (cancelled) return;
      } finally {
        if (!cancelled) setMatchLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [service, center, isOnline]);

  const addOnServices = services.filter((item) => (item as Service & { parent?: string }).parent === service?.id);
  const selectedAddOns = addOnServices.filter((item) => selectedSubServiceIds.includes(item.id));
  /** Premium requests pay the Premium rate; Regular and "both" start at base. */
  const priceOf = (item: Service) => tierFilter === "premium"
    ? (Number(item.premiumPrice) > 0 ? Number(item.premiumPrice) : item.price)
    : item.price;
  const bookingTotal = (service ? priceOf(service) : 0) +
    selectedAddOns.reduce((sum, item) => sum + priceOf(item), 0);
  const discountApplied = Math.min(couponDiscount, bookingTotal);
  const taxableAmount = Math.max(0, bookingTotal - discountApplied);
  const cgstAmount = gst.enabled ? Math.round(taxableAmount * gst.cgstRate) / 100 : 0;
  const sgstAmount = gst.enabled ? Math.round(taxableAmount * gst.sgstRate) / 100 : 0;
  const totalGst = Math.round((cgstAmount + sgstAmount) * 100) / 100;
  const grandTotal = Math.round((taxableAmount + totalGst) * 100) / 100;

  useEffect(() => {
    const fromUrl = (search.get("coupon") ?? "").trim().toUpperCase();
    if (fromUrl) setCouponInput(fromUrl);
  }, [search, service]);

  useEffect(() => {
    if (!service) return;
    let cancelled = false;
    const params = new URLSearchParams({ serviceId: service.id, amount: String(bookingTotal), category: service.category });
    if (service.categoryId) params.set("categoryId", service.categoryId);
    if (selectedSubServiceIds.length) params.set("serviceIds", selectedSubServiceIds.join(","));
    void fetch(`/api/coupons?${params.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.gst) setGst(data.gst);
        setCouponsAvailable(Array.isArray(data.coupons) ? data.coupons : []);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [service, tierFilter, selectedSubServiceIds, bookingTotal]);

  const applyCoupon = async (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!service || !code) {
      setCouponCode("");
      setCouponName("");
      setCouponDiscount(0);
      setCouponMessage(null);
      return;
    }
    setCouponBusy(true);
    setCouponMessage(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          serviceId: service.id,
          serviceIds: selectedSubServiceIds,
          categoryId: service.categoryId,
          category: service.category,
          amount: bookingTotal,
        }),
      });
      const data = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; discount?: number; coupon?: { name?: string } };
      if (!res.ok || !data.ok) throw new Error(data.error || "Coupon is not valid");
      setCouponCode(code);
      setCouponInput(code);
      setCouponName(data.coupon?.name || code);
      setCouponDiscount(Math.round(Number(data.discount ?? 0)));
      setCouponMessage(`Coupon applied: ₹${Math.round(Number(data.discount ?? 0))} off`);
    } catch (error) {
      setCouponCode("");
      setCouponName("");
      setCouponDiscount(0);
      setCouponMessage(error instanceof Error ? error.message : "Coupon is not valid");
    } finally {
      setCouponBusy(false);
    }
  };
  const minutesFor = (item: Service) => {
    const explicit = Number((item as Service & { durationMinutes?: number }).durationMinutes);
    if (explicit > 0) return explicit;
    const nums = item.duration.match(/\d+/g)?.map(Number) ?? [];
    return nums.length ? Math.round(nums.reduce((a,b)=>a+b,0) / nums.length) : 0;
  };
  const bookingDuration = service ? minutesFor(service) + selectedAddOns.reduce((sum,item)=>sum+minutesFor(item),0) : 0;

  // already ranked by the server — the page never re-orders the ring
  const candidates = results;
  const visibleResults = tierFilter === "both"
    ? results
    : results.filter((row) => providerTierOf(row.provider) === tierFilter);

  const found = phase === "found" ? (accepted ?? candidates[foundIdx]) : undefined;

  const markers: MapProviderMarker[] = useMemo(
    () =>
      results
        .filter((r) => tierFilter === "both" || providerTierOf(r.provider) === tierFilter)
        .map((r) => ({
          id: r.provider.id,
          point: { lat: r.provider.lat, lng: r.provider.lng },
          rating: r.provider.rating,
          name: r.provider.name,
          pulse: phase === "searching",
        })),
    [results, phase, tierFilter],
  );

  // analytics: one event per visit
  const viewedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!service || !center) return;
    if (viewedRef.current === service.id) return;
    viewedRef.current = service.id;
    trackServiceProvidersViewed({
      serviceId: service.id,
      category: service.category,
      providerCount: results.length,
    });
  }, [service, center, results.length]);

  // The request lives on the server; while it is dispatched we poll it so the
  // first Pro to accept appears here — the notify list is already withdrawn
  // for everyone else in the same write.
  useEffect(() => {
    if (phase !== "searching" || !bookingId || !user) return;
    let stopped = false;
    const check = async () => {
      const rows = await listBookings(user.id);
      if (stopped) return;
      const live = rows.find((b) => b.id === bookingId);
      if (!live) return;
      setDispatchProgress({ ringKm: live.dispatchRingKm ?? live.dispatchRadiusKm ?? 0, totalNotified: live.dispatchNotifiedTotal ?? live.notifiedIds?.length ?? 0, currentNotified: live.notifiedIds?.length ?? 0, deadlineAt: live.dispatchDeadlineAt ?? (live.createdAt + 5 * 60_000) });
      if (live.dispatchFailedAt) { setPhase("failed"); return; }
      if (live.providerId && live.status !== "dispatched") {
        const match = results.find((r) => r.provider.id === live.providerId);
        setAccepted(match ?? fromProfile(live.providerProfile));
        setPhase("found");
      }
    };
    const id = window.setInterval(() => void check(), 3000);
    void check();
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [phase, bookingId, user, results]);

  const handleDispatch = async () => {
    if (!isOnline && useTempAddress && !isTempAddressComplete(tempAddressValue)) {
      setDispatchError("Please complete the temporary address: building, state, city and a valid 6-digit pin code.");
      return;
    }
    if (!service || !user || (!isOnline && !center)) {
      setDispatchError("Booking could not start. Please check your sign-in and allow current location access, then try again.");
      return;
    }
    if (!profileComplete) {
      setDispatchError("Please complete your profile first to book.");
      return;
    }
    setDispatchError(null);
    trackBookingCheckoutOpened({ serviceId: service.id, providerId: results[0]?.provider.id ?? "" });
    setBusy(true);
    try {
      const scheduled = Boolean(!isOnline && dateParam && dateParam !== todayIso());
      let addr: Address;
      let dispatchOrigin: GeoPoint | undefined;
      if (isOnline) {
        addr = { id: "online", label: "Online session", line1: "Online video class", city: "Online", pincode: "" };
      } else {
        const hasAddressCoords = selectedAddress?.lat != null && selectedAddress?.lng != null;
        dispatchOrigin = hasAddressCoords
          ? { lat: selectedAddress!.lat as number, lng: selectedAddress!.lng as number }
          : scheduled
            ? (center ?? await browserLocation())
            : await browserLocation();
        const dispatchPlace = hasAddressCoords
          ? { label: [selectedAddress!.area, selectedAddress!.line1].filter(Boolean).join(", ") || selectedAddress!.label, city: selectedAddress!.city, pincode: selectedAddress!.pincode }
          : scheduled
            ? { label: location?.label ?? "Selected service address", city: location?.city ?? "", pincode: "" }
            : await reverseGeocode(dispatchOrigin);
        addr = {
          id: hasAddressCoords ? (selectedAddress!.id || "saved") : "live",
          label: dispatchPlace.label.split(",")[0] || "Current location",
          line1: dispatchPlace.label,
          city: dispatchPlace.city || location?.city || "",
          pincode: dispatchPlace.pincode ?? "",
          lat: dispatchOrigin.lat,
          lng: dispatchOrigin.lng,
          state: selectedAddress?.state,
          area: selectedAddress?.area,
        };
      }
      if (!isOnline && addr.lat != null && addr.lng != null) {
        const areaRes = await fetch(`/api/service-areas?lat=${addr.lat}&lng=${addr.lng}`, { cache: "no-store" });
        const areaData = await areaRes.json().catch(() => ({})) as { available?: boolean; message?: string };
        if (areaData.available === false) {
          const message = areaData.message || SERVICE_AREA_MESSAGE;
          setServiceAreaError(message);
          setDispatchError(message);
          return;
        }
      }
      const created = await createBooking({
        userId: user.id,
        phone: user.phone,
        serviceId: service.id,
        serviceName: labels(service).name,
        providerId: "",
        providerName: "",
        address: addr,
        mode: scheduled ? "scheduled" : "instant",
        date: dateParam ?? todayIso(),
        slot: timeParam ?? "ASAP",
        amount: bookingTotal,
        tierPreference: tierFilter,
        couponCode: couponCode || undefined,
        selectedSubServiceIds,
        notes: isOnline ? bookingNotes.trim() : undefined,
        status: "dispatched",
        createdAt: Date.now(),
        dispatchedAt: Date.now(),
        ...(isOnline ? { deliveryMode: "online" as const } : { originPoint: dispatchOrigin, etaMinutes: etaMinutes(results[0]?.distanceKm ?? 0) }),
      } as Omit<Booking, "id">);
      setBookingId(created.id);
      setDispatchProgress({ ringKm: created.dispatchRingKm ?? created.dispatchRadiusKm ?? 1, totalNotified: created.dispatchNotifiedTotal ?? created.notifiedIds?.length ?? 0, currentNotified: created.notifiedIds?.length ?? 0, deadlineAt: created.dispatchDeadlineAt ?? (created.createdAt + 5 * 60_000) });
      setAccepted(null);
      setFoundIdx(0);
      setPhase("searching");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to send this booking request.";
      setDispatchError(message);
      console.error("[booking-dispatch] request failed", error);
    } finally {
      setBusy(false);
    }
  };

  const handleUserAccept = useCallback(() => {
    if (!bookingId) return;
    router.push(`/track/${bookingId}`);
  }, [bookingId, router]);

  const requestLogin = () => {
    const next = encodeURIComponent(`/services/${slug}/providers${window.location.search}`);
    router.push(`/login?next=${next}`);
  };

  if (!service) {
    if (!catalogReady) {
      return (
        <div className="section-shell py-16 text-center" aria-busy>
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-600" />
          <p className="mt-3 text-sm text-slate-500">{s.common.loading}</p>
        </div>
      );
    }
    return (
      <div className="section-shell py-16 text-center">
        <h1 className="text-xl font-normal">{s.providers.notFound}</h1>
        <Link href="/services" className="btn-primary mt-4">
          {s.common.browse}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <button
        type="button"
        onClick={() => router.back()}
        className="mb-4 flex items-center gap-1.5 text-sm font-normal text-slate-500 hover:text-blue-600"
      >
        <ArrowLeft className="h-4 w-4" /> {s.providers.back}
      </button>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-normal tracking-tight text-slate-900 sm:text-3xl">
            {isOnline ? `${results.length} teacher${results.length === 1 ? "" : "s"} available` : fill(s.dispatch.nearbyTitle, { n: results.length })}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isOnline
              ? `Live online class for ${labels(service).name}. Teacher class accept karke web/app se class chalayega.`
              : fill(s.dispatch.nearbySub, {
                  km: matchInfo.radiusKm,
                  service: labels(service).name,
                })}
            {dateParam && timeParam ? ` · ${dateParam} · ${timeParam}` : ""}
          </p>
        </div>
        <span className="rounded-full bg-flame-50 px-3 py-1.5 text-xs font-normal text-flame-700">
          {isOnline ? "Online class" : fill(s.dispatch.radiusBadge, { km: matchInfo.radiusKm })}
        </span>
      </div>

      {/* ------------------------------- map ------------------------------- */}
      {isOnline ? (
        <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
          <p className="font-normal text-indigo-950">Online live class</p>
          <p className="mt-1 text-sm text-indigo-800">
            Is service ke liye teacher ko aapke ghar aane ki zarurat nahi hai. Booking ke baad teacher aapke topic ke hisaab se live online class lega. Aapko kisi location ki zarurat nahi.
          </p>
        </div>
      ) : center ? (
        <div className="relative mt-4">
          <DispatchMap
            className="h-[52vh] min-h-[340px] w-full"
            center={center}
            user={center}
            providers={markers}
            radiusKm={matchInfo.radiusKm}
          />
          {/* overlay chip: notification status (hidden once the Pro card takes over) */}
          {phase !== "found" && (
          <div className="pointer-events-none absolute left-3 top-3 z-[500] max-w-[calc(100%-1.5rem)] rounded-2xl bg-white/95 px-4 py-2.5 shadow-lg ring-1 ring-slate-200 backdrop-blur">
            <p className="flex items-center gap-2 text-sm font-normal text-navy">
              <BellRing
                className={`h-4 w-4 text-flame-600 ${phase === "searching" ? "animate-pulse" : ""}`}
              />
              {phase === "idle"
                ? fill(s.dispatch.notifyNote, { n: results.length })
                : s.dispatch.searching}
            </p>
            {phase === "searching" && (
              <p className="mt-0.5 text-xs text-slate-500">{s.dispatch.searchingNote}</p>
            )}
          </div>
          )}
        </div>
      ) : (
        <div className="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 p-12 text-slate-500">
          {locating ? (
            <p className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" /> {s.providers.waiting}
            </p>
          ) : (
            <>
              <p className="font-normal text-slate-700">{s.dispatch.waitingLocation}</p>
              <p className="max-w-sm text-center text-sm">
                {fill(s.dispatch.waitingLocationNote, { km: WIDE_RING_KM })}
              </p>
              <LocationButton variant="inline" />
            </>
          )}
        </div>
      )}

      {/* --------------------------- bottom sheet --------------------------- */}
      <div className="card mt-4 p-5">
        {phase === "idle" && addOnServices.length > 0 && (
          <div className="mb-5 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-normal text-slate-900">Customize your service</h2>
                <p className="text-xs text-slate-500">Add related services to the same booking.</p></div>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-normal text-blue-700">{selectedAddOns.length} add-ons</span>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {addOnServices.map(item => (
                <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white bg-white p-3 shadow-sm">
                  <input type="checkbox" checked={selectedSubServiceIds.includes(item.id)}
                    onChange={e => setSelectedSubServiceIds(current => e.target.checked ? [...current,item.id] : current.filter(id=>id!==item.id))}
                    className="h-4 w-4 accent-blue-600"/>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-normal text-slate-800">{item.name}</span>
                    <span className="text-xs text-slate-500">{minutesFor(item) || "—"} min</span></span>
                  <span className="text-sm font-normal text-slate-900">+₹{item.price}</span>
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-blue-100 pt-3 text-sm">
              <span className="text-slate-600">Estimated total: <b className="text-slate-900">₹{bookingTotal}</b></span>
              <span className="text-slate-600">Estimated time: <b className="text-slate-900">{bookingDuration ? `${bookingDuration} min` : service.duration}</b></span>
            </div>
          </div>
        )}
        {phase === "idle" && (
          <div className="mb-5 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4">
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[180px] flex-1 text-xs font-normal text-slate-700">Coupon code
                <input value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} placeholder="e.g. WELCOME10" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" />
              </label>
              <button type="button" disabled={couponBusy} onClick={() => void applyCoupon(couponInput)} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-normal text-white disabled:opacity-50">{couponBusy ? "Checking…" : "Apply"}</button>
              {couponCode && <button type="button" onClick={() => void applyCoupon("")} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-600">Remove</button>}
            </div>
            {couponMessage && <p className={`mt-2 text-xs font-normal ${couponCode ? "text-emerald-700" : "text-rose-700"}`}>{couponMessage}</p>}
            {couponsAvailable.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {couponsAvailable.map((c) => (
                  <button key={c.code} type="button" onClick={() => void applyCoupon(c.code)} className={`rounded-full border px-3 py-1 text-[11px] font-normal ${couponCode === c.code ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-200 bg-white text-emerald-800"}`}>
                    {c.code} · {c.name} (−₹{c.discount})
                  </button>
                ))}
              </div>
            )}
            <div className="mt-3 border-t border-emerald-100 pt-3 text-sm">
              <div className="flex justify-between py-0.5 text-xs text-slate-600"><span>Service amount</span><span>₹{bookingTotal}</span></div>
              {discountApplied > 0 && <div className="flex justify-between py-0.5 text-xs text-emerald-700"><span>Coupon discount{couponCode ? ` (${couponCode})` : ""}</span><span>-₹{discountApplied}</span></div>}
              <div className="flex justify-between py-0.5 text-xs text-slate-600"><span>Taxable amount</span><span>₹{taxableAmount}</span></div>
              {gst.enabled && totalGst > 0 && <>
                <div className="flex justify-between py-0.5 text-xs text-slate-600"><span>CGST ({gst.cgstRate}%)</span><span>₹{cgstAmount}</span></div>
                <div className="flex justify-between py-0.5 text-xs text-slate-600"><span>SGST ({gst.sgstRate}%)</span><span>₹{sgstAmount}</span></div>
                <div className="flex justify-between py-0.5 text-xs text-slate-600"><span>Total GST ({gst.gstRate}%)</span><span>₹{totalGst}</span></div>
              </>}
              <div className="mt-1 flex justify-between border-t border-emerald-100 pt-2 text-sm font-normal text-slate-900"><span>Grand total payable</span><span>₹{grandTotal}</span></div>
            </div>
          </div>
        )}
        {phase === "idle" && (isOnline || center) && results.length > 0 && (
          <div className="mb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-normal text-slate-900">{isOnline ? "Available Teachers" : "Nearby Premium & Regular Pros"}</h2>
                <p className="text-xs text-slate-500">
                  {isOnline ? "Verified teachers for this online class. Choose which tier gets this request." : "Premium Pros charge their brand rate. Choose which Pros get this request."}
                </p>
              </div>
              <div className="flex gap-1 rounded-full bg-slate-100 p-1">
                {(["both", "premium", "regular"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`rounded-full px-3 py-1 text-xs font-normal transition ${
                      tierFilter === tier ? "bg-white text-navy shadow-sm" : "text-slate-500"
                    }`}
                  >
                    {tier === "both" ? "All" : tier === "premium" ? "Premium" : "Regular"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {visibleResults.map(({ provider, distanceKm }) => {
                const premium = providerTierOf(provider) === "premium";
                return (
                  <div key={provider.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-xs font-normal text-white">
                      {provider.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-normal text-slate-900">{provider.name}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-normal ${
                          premium ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"
                        }`}>
                          {premium && <Crown className="h-3 w-3" />} {premium ? "Premium" : "Regular"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {provider.rating} ★ · {isOnline ? "Online class" : formatDistance(distanceKm)} · ₹{priceOf(service)} {service.unit}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            {visibleResults.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">
                No {tierFilter} Pro is free nearby right now. Choose “All” or another tier.
              </p>
            )}
          </div>
        )}

        {(isOnline || center) && results.length === 0 && !matchLoading && (
          <div className="text-center">
            <p className="font-normal text-slate-900">
              {fill(s.dispatch.noProviders, { km: WIDE_RING_KM })}
            </p>
            <p className="mt-1 text-sm text-slate-500">{s.dispatch.noProvidersNote}</p>
            <Link href="/services" className="btn-ghost mt-4">
              {s.common.browse}
            </Link>
          </div>
        )}

        {serviceAreaError && phase === "idle" && !isOnline && (
          <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-normal text-amber-900">
            {serviceAreaError}
          </div>
        )}
        {dispatchError && phase === "idle" && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-normal text-red-800">
            {dispatchError}
          </div>
        )}
        {phase === "idle" && isOnline && (
          <div className="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
            <h2 className="text-sm font-normal text-navy">Online class details</h2>
            <p className="mt-1 text-xs text-slate-600">Teacher live video class lega. Neeche class, chapter ya doubt likhein taaki teacher ready ho kar aaye.</p>
            <label className="mt-3 block text-xs font-normal text-slate-700">Topic / class / doubt (optional)
              <textarea value={bookingNotes} onChange={e => setBookingNotes(e.target.value)} maxLength={500} rows={3} placeholder="Example: Class 9 Maths — fractions and decimals" className="mt-1 w-full rounded-xl border border-indigo-200 bg-white p-3 text-sm outline-none focus:border-indigo-500" />
            </label>
          </div>
        )}
        {phase === "idle" && !isOnline && (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-normal text-navy">Service address</h2>
              <div className="flex gap-2">
                <button type="button" onClick={() => setUseTempAddress(false)} className={`rounded-lg border px-3 py-1 text-xs font-normal ${!useTempAddress ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>Saved</button>
                <button type="button" onClick={() => setUseTempAddress(true)} className={`rounded-lg border px-3 py-1 text-xs font-normal ${useTempAddress ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>For someone else</button>
              </div>
            </div>
            {useTempAddress ? (
              <AddressFields value={tempAddressValue} onChange={setTempAddressValue} />
            ) : (
              <div className="space-y-2">
                {addresses.length === 0 && <p className="text-xs text-slate-500">No saved addresses. Add one in your profile.</p>}
                {addresses.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAddressId(a.id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${selectedAddressId === a.id ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:border-blue-300"}`}
                  >
                    <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 ${selectedAddressId === a.id ? "border-blue-600" : "border-slate-300"}`}>{selectedAddressId === a.id && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-normal text-navy">{a.label}{a.isDefault ? " · Default" : ""}</span>
                      <span className="block truncate text-xs text-slate-500">{[a.area, a.line1].filter(Boolean).join(", ")}, {a.city} {a.pincode ? `– ${a.pincode}` : ""}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {(isOnline || center) && phase === "idle" && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-slate-600">
              <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-flame-600" />
              <p>
                <span className="mt-0.5 block text-xs text-slate-400">
                  {isOnline
                    ? (results[0] ? "Verified teacher selected by rating · Online live class" : "No teacher is online right now. Send request to check availability.")
                    : (results[0] ? `${formatDistance(results[0].distanceKm)} · ${s.dispatch.radiusBadge.replace("{km}", String(matchInfo.radiusKm))}` : "No provider is online nearby yet — we will keep searching up to 5 km for 5 minutes.")}
                </span>
              </p>
            </div>
            {user ? (
              profileComplete ? (
                <button
                  type="button"
                  onClick={() => void handleDispatch()}
                  disabled={busy}
                  className="btn-accent justify-center px-6 py-3"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <BellRing className="h-4 w-4" />
                  )}
                  {s.dispatch.sendRequest}
                </button>
              ) : (
                <div className="flex flex-col items-end gap-1">
                  <button type="button" disabled className="btn-accent justify-center px-6 py-3 opacity-50 cursor-not-allowed">
                    {s.dispatch.sendRequest}
                  </button>
                  <Link href="/dashboard?setup=1" className="text-xs font-normal text-blue-700 underline">
                    Complete your profile first
                  </Link>
                </div>
              )
            ) : (
              <button type="button" onClick={requestLogin} className="btn-primary justify-center px-6 py-3">
                {s.dispatch.loginToBook}
              </button>
            )}
          </div>
        )}

        {phase === "searching" && (
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-flame-50">
              <Loader2 className="h-5 w-5 animate-spin text-flame-600" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-normal text-slate-900">{s.dispatch.searching}</p>
              <p className="text-sm text-slate-500">{isOnline ? `Online class request · ${dispatchProgress.totalNotified || dispatchProgress.currentNotified} teacher(s) notified` : `Ring ${Math.max(1, dispatchProgress.ringKm)} / 5 km · ${dispatchProgress.totalNotified} providers notified · ${dispatchProgress.currentNotified} in this ring`}</p>
              <p className="text-xs font-normal text-slate-500">Time remaining: {new Date(Math.max(0, dispatchProgress.deadlineAt - now)).toISOString().slice(14, 19)}</p>
            </div>
            <button type="button" disabled={busy} onClick={() => void (async () => { if (!user || !bookingId) return; if (!window.confirm(s.bookings.cancelConfirmBooking)) return; setBusy(true); try { await updateBooking(user.id, bookingId, { status: "cancelled" }); setPhase("idle"); setBookingId(null); void refreshUser(); } finally { setBusy(false); } })()} className="btn-ghost px-3 py-2 text-sm">
              <X className="h-4 w-4" /> {s.dispatch.cancelRequest}
            </button>
          </div>
        )}
        {phase === "failed" && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="font-normal text-red-900">No provider is accepting your request right now.</p>
            <p className="mt-1 text-sm text-red-800">Please try again after some time.</p>
          </div>
        )}

        {phase === "found" && found && (
          <div>
            <div className="flex items-center gap-2 text-sm font-normal text-green-700">
              <CheckCircle2 className="h-4 w-4" /> {s.dispatch.foundTitle}
              <span className="font-normal text-slate-500">— {s.dispatch.foundSub}</span>
            </div>

            {/* --------- accepted Pro's full detail card --------- */}
            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-base font-normal text-white">
                  {found.provider.name
                    .split(" ")
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-normal text-slate-900">{found.provider.name}</h3>
                    {found.provider.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-normal text-blue-700">
                        <BadgeCheck className="h-3 w-3" /> {s.dispatch.verified}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-normal ${
                        found.provider.policeVerified
                          ? "bg-green-100 text-green-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {found.provider.policeVerified
                        ? s.dispatch.policeVerified
                        : s.dispatch.notPolice}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="flex items-center gap-1 font-normal text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {found.provider.rating} ·{" "}
                      {fill(s.dispatch.reviewsCount, {
                        n: found.provider.reviewCount ?? found.provider.jobs,
                      })}
                    </span>
                    <span className="flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5" />
                      {fill(s.dispatch.jobsCount, { n: found.provider.jobs })}
                    </span>
                    <span>
                      {fill(s.dispatch.experience, { n: found.provider.experience })}
                    </span>
                    <span className="font-normal text-navy">
                      {fill(s.dispatch.hourlyRate, { n: found.provider.hourlyRate ?? 199 })}
                    </span>
                    <span>{isOnline ? "Online class" : formatDistance(found.distanceKm)}</span>
                  </div>

                  {found.provider.reviews && found.provider.reviews.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {found.provider.reviews.map((rv) => (
                        <li
                          key={rv.author + rv.text}
                          className="rounded-lg bg-white p-2.5 text-xs text-slate-600 ring-1 ring-slate-200"
                        >
                          <span className="flex items-center gap-1.5 font-normal text-slate-800">
                            {rv.author}
                            <span className="flex items-center gap-0.5 font-normal text-amber-600">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              {rv.rating}
                            </span>
                          </span>
                          <p className="mt-0.5">{rv.text}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void handleUserAccept()}
                  disabled={busy}
                  className="btn-accent flex-1 justify-center px-5 py-3"
                >
                  {s.dispatch.accept}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}

export default function ProvidersPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 text-center text-sm text-slate-400">Loading…</div>
      }
    >
      <ProvidersFlow />
    </Suspense>
  );
}