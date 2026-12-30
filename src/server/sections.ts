/**
 * Admin section builder — turns a sidebar slug into { title, description,
 * columns, rows, kpis, fields } using ONLY real database rows.
 *
 * - Plain sections read their collection directly.
 * - Derived sections (invoices, payments, commission, insights…) are
 *   projections of bookings / wallets — they return an honest empty list
 *   when no real data exists. No placeholder statistics are ever produced.
 * - `fields` describe the add/edit form for editable sections.
 */
import { all, ready } from "./db";
import { commissionRate, gstConfig } from "./settings";
import { bookingBill, gstSummary } from "../lib/billing";
import type { ServiceRow } from "./catalog";
import { ICON_NAMES } from "../lib/service-icons";
import { migrateLegacyBlockedCustomers } from "./suspension";
import type { Booking, Provider, User } from "../lib/types";
import type { Column, Field, SectionDef } from "../lib/admin/types";

export type { Field, SectionDef };


const DAY = 24 * 60 * 60 * 1000;
const LIVE = new Set(["dispatched", "accepted", "enroute", "arrived", "in_progress", "pending_confirm"]);
const inr = (n: number): string => "₹" + Math.round(n).toLocaleString("en-IN");
const dateFmt = (ts: number): string =>
  new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
/** Short human booking reference shown in admin tables (raw ids stay in rows). */
export const bookingCode = (id: string): string =>
  "BKG-" + id.replace(/[^a-zA-Z0-9]/g, "").slice(-5).toUpperCase();

function fullName(u: User & { firstName?: string; lastName?: string }): string {
  return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
}

/* ── shared projections ─────────────────────────────────────────── */

async function usersAsCustomers(details: boolean) {
  const [users, bookings, addresses] = await Promise.all([all<User & { createdAt: number; status?: string }>("users"), all<Booking>("bookings"), all<{ userId: string; line1: string; city: string; pincode: string }>("addresses")]);
  return users
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((u) => {
      const mine = bookings.filter((b) => b.userId === u.id);
      const base = {
        id: u.id,
        name: fullName(u) || "(profile pending)",
        phone: u.phone,
        area: addresses.find((a) => a.userId === u.id)?.city ?? "—",
        bookings: mine.length,
        spend: inr(mine.filter((b) => b.status === "completed").reduce((s, b) => s + b.amount, 0)),
        joined: dateFmt(u.createdAt),
        statusLabel: u.status === "blocked" ? "Blocked" : u.status === "suspended" ? "Suspended" : "Active",
        // raw values for the edit form (columns above drive what is displayed)
        status: u.status === "blocked" ? "blocked" : u.status === "suspended" ? "suspended" : "active",
        platform: u.registrationPlatform === "mobile_app" ? "Mobile App" : "Website",
        city: addresses.find((a) => a.userId === u.id)?.city ?? "—",
        address: addresses.find((a) => a.userId === u.id)?.line1 ?? "—",
        pincode: addresses.find((a) => a.userId === u.id)?.pincode ?? "—",
        registered: u.createdAt ? new Date(u.createdAt).toLocaleString("en-IN") : "—",
        firstName: u.firstName ?? "",
        lastName: u.lastName ?? "",
        email: u.email ?? "",
        _userId: u.id,
      };
      return details ? { ...base, email: u.email || "—", referral: u.referralCode ?? "—" } : base;
    });
}

function bookingRows(bookings: Booking[], users: User[]) {
  const nameOf = (id: string) => {
    const u = users.find((x) => x.id === id);
    return u ? fullName(u) || u.phone : id || "—";
  };
  const tone = (s: string) =>
    s === "completed" ? "green" : s === "cancelled" ? "red" : LIVE.has(s) ? "sky" : s === "accepted" ? "blue" : "grey";
  return bookings
    .slice()
    .sort((a, b) => (b.dispatchedAt ?? b.createdAt) - (a.dispatchedAt ?? a.createdAt))
    .map((b) => ({
      id: b.id,
      code: bookingCode(b.id), // short human code, e.g. BKG-XT3QL
      customer: nameOf(b.userId),
      provider: b.providerName || "—",
      service: b.serviceName,
      location: [b.address?.label, b.address?.city].filter(Boolean).join(", ") || "—",
      amount: inr(b.amount),
      status: b.status === "dispatched" ? "Searching" : b.status === "pending_confirm" ? "Awaiting OTP" : b.status[0].toUpperCase() + b.status.slice(1),
      tone: tone(b.status),
      payment: b.paymentStatus === "verified" || b.paidAt ? "Verified" : b.paymentStatus === "reported" ? "Reported — pending Admin" : b.paymentStatus === "disputed" ? "Disputed" : "Unpaid",
      cancellation: b.status === "cancelled" ? `${b.cancelledBy ?? "unknown"}: ${b.cancellationReason ?? "No reason recorded"}` : "—",
      time: dateFmt(b.dispatchedAt ?? b.createdAt),
      _bookingId: b.id,
    }));
}

/* ── section registry ───────────────────────────────────────────── */

export async function buildSection(slug: string): Promise<SectionDef | null> {
  await ready();
  // Old-rule cancellation blocks show as 15-day suspensions in Admin lists.
  await migrateLegacyBlockedCustomers().catch((error) => console.error("[suspension] legacy block migration failed", error));
  const [users, bookings, providers, wallets, serviceRows] = await Promise.all([
    all<User & { createdAt: number; status?: string }>("users"),
    all<Booking>("bookings"),
    all<Provider & { createdAt?: number; kycStatus?: string; walletBalance?: number; phone?: string; status?: string }>("providers"),
    all<{ providerId: string; balance: number }>("wallets"),
    all<{ id: string; name: string }>("services"),
  ]);
  /** live wallet balance (the wallets collection is the source of truth) */
  const walletOf = (id: string): number =>
    wallets.find((w) => w.providerId === id)?.balance ?? 0;
  /** service ids → display names for the table */
  const serviceName = (id: string): string =>
    serviceRows.find((s) => s.id === id)?.name ?? id;

  const bookingCols: Column[] = [
    { key: "code", label: "Booking" },
    { key: "customer", label: "Customer" },
    { key: "service", label: "Service" },
    { key: "location", label: "Location" },
    { key: "amount", label: "Amount", align: "right" },
    { key: "status", label: "Status" },
    { key: "payment", label: "Payment" },
    { key: "cancellation", label: "Cancellation details" },
    { key: "time", label: "Time" },
  ];

  const done = bookings.filter((b) => b.status === "completed");
  const cancelled = bookings.filter((b) => b.status === "cancelled");
  const live = bookings.filter((b) => LIVE.has(b.status));
  const monthAgo = Date.now() - 30 * DAY;

  switch (slug) {
    /* BOOKINGS ---------------------------------------------------- */
    case "all-bookings":
      return {
        title: "All Bookings",
        description: "Every real booking — live, scheduled, completed and cancelled.",
        columns: bookingCols,
        rows: bookingRows(bookings, users),
        collection: "bookings",
        readOnly: true,
        kpis: [
          { label: "Total", value: String(bookings.length) },
          { label: "Live now", value: String(live.length) },
          { label: "Completed", value: String(done.length) },
        ],
      };
    case "live-bookings":
      return {
        title: "Live Bookings",
        description: "In-flight dispatches — searching, assigned, on the way, in progress.",
        columns: bookingCols,
        rows: bookingRows(live, users),
        readOnly: true,
        kpis: [
          { label: "Live now", value: String(live.length) },
          { label: "Searching", value: String(bookings.filter((b) => b.status === "dispatched").length) },
          { label: "In progress", value: String(bookings.filter((b) => b.status === "in_progress").length) },
        ],
      };
    case "missed-bookings": {
      const rows: Array<Record<string, string | number>> = [];
      for (const b of bookings) {
        const history = b.providerOfferHistory ?? [];
        const missedIds = new Set([
          ...(b.missedProviderIds ?? []),
          ...history.filter((h) => h.outcome === "missed").map((h) => h.providerId),
        ]);
        if (!missedIds.size) continue;
        const customer = users.find((u) => u.id === b.userId);
        for (const pid of missedIds) {
          const pro = providers.find((p) => p.id === pid);
          const outcome = history.find((h) => h.providerId === pid && h.outcome === "missed");
          rows.push({
            id: `${b.id}-${pid}`,
            booking: bookingCode(b.id),
            customer: customer ? (fullName(customer) || customer.phone) : b.userId,
            service: b.serviceName,
            provider: pro?.name ?? pid,
            outcome: "Missed — no response",
            bookingStatus: b.status,
            when: dateFmt(outcome?.at ?? b.createdAt),
          });
        }
      }
      rows.sort((a, b) => String(b.when).localeCompare(String(a.when)));
      return {
        title: "Missed Bookings",
        description: "Offers that expired without a provider response, recorded per provider from real dispatch history.",
        columns: [
          { key: "booking", label: "Booking" },
          { key: "customer", label: "Customer" },
          { key: "service", label: "Service" },
          { key: "provider", label: "Provider" },
          { key: "outcome", label: "Outcome" },
          { key: "bookingStatus", label: "Booking status" },
          { key: "when", label: "When" },
        ],
        rows,
        readOnly: true,
        kpis: [
          { label: "Missed offers", value: String(rows.length) },
          { label: "Bookings affected", value: String(new Set(rows.map((r) => String(r.booking))).size) },
        ],
      };
    }
    case "cancelled-bookings":
      return {
        title: "Cancelled Bookings",
        description: "Bookings cancelled before or during service.",
        columns: bookingCols,
        rows: bookingRows(cancelled, users),
        readOnly: true,
        kpis: [
          { label: "Cancelled", value: String(cancelled.length) },
          { label: "Rate", value: bookings.length ? `${Math.round((cancelled.length / bookings.length) * 1000) / 10}%` : "—" },
        ],
      };

    /* CUSTOMERS --------------------------------------------------- */
    case "customers":
      return {
        title: "Customers",
        description: "All customer accounts registered through the website or mobile app, with booking and profile details.",
        columns: [
          { key: "name", label: "Name" },
          { key: "phone", label: "Phone" },
          { key: "platform", label: "Registered via" },
          { key: "area", label: "City" },
          { key: "bookings", label: "Bookings", align: "right" },
          { key: "spend", label: "Total spend", align: "right" },
          { key: "joined", label: "Joined" },
          { key: "statusLabel", label: "Status" },
        ],
        rows: await usersAsCustomers(false),
        collection: "users",
        fields: [
          { key: "firstName", label: "First name", help: "Customer ka pehla naam — profile page par yahi dikhta hai. Phone OTP ke baad khud bhara ja sakta hai." },
          { key: "lastName", label: "Last name", help: "Apna naam. Optional hai — khaali chhoda ja sakta hai." },
          { key: "email", label: "Email", help: "Optional. Receipts / offers ke liye. Format: name@example.com" },
          { key: "status", label: "Status", type: "select", options: ["active", "blocked", "suspended"], help: "active = account chalu, booking kar sakta hai. blocked = login/book band (refund ya violation case me). suspended = 3 se zyada cancellation par 15 din ka temporary suspension." },
        ],
        kpis: [
          { label: "Total customers", value: String(users.length) },
          { label: "New (30d)", value: String(users.filter((u) => u.createdAt >= monthAgo).length) },
          { label: "Active", value: String(users.filter((u) => u.status !== "blocked").length) },
        ],
      };
    case "suspended-accounts": {
      const suspendedUsers = users.filter((u) => u.status === "suspended" && Number(u.suspendedUntil ?? 0) > Date.now());
      const rows = suspendedUsers
        .slice()
        .sort((a, b) => Number(b.suspendedAt ?? 0) - Number(a.suspendedAt ?? 0))
        .map((u) => ({
          id: u.id,
          name: fullName(u) || "(profile pending)",
          phone: u.phone,
          reason: u.suspensionReason ?? "Repeated booking cancellations",
          cancellations: Number(u.cancellationCount ?? 0),
          suspendedOn: u.suspendedAt ? dateFmt(Number(u.suspendedAt)) : "—",
          suspendedUntil: u.suspendedUntil ? dateFmt(Number(u.suspendedUntil)) : "—",
          request: u.unsuspendRequest?.status === "pending"
            ? `Requested ${new Date(u.unsuspendRequest.requestedAt).toLocaleString("en-IN")}`
            : "—",
          status: "suspended",
          _userId: u.id,
        }));
      return {
        title: "Suspended Accounts",
        description: "Customer accounts suspended for 15 days after more than three booking cancellations. Verify the request and unsuspend to reactivate the account.",
        columns: [
          { key: "name", label: "Customer" },
          { key: "phone", label: "Phone" },
          { key: "reason", label: "Suspended because" },
          { key: "cancellations", label: "Cancellations", align: "right" },
          { key: "suspendedOn", label: "Suspended on" },
          { key: "suspendedUntil", label: "Suspended until" },
          { key: "request", label: "Unsuspend request" },
        ],
        rows,
        collection: "users",
        readOnly: true,
        kpis: [
          { label: "Suspended accounts", value: String(rows.length) },
          { label: "Unsuspend requests", value: String(suspendedUsers.filter((u) => u.unsuspendRequest?.status === "pending").length) },
        ],
      };
    }
    case "customer-details":
      return {
        title: "Customer Details",
        description: "Detailed customer profiles, contact information, registration source, address and booking history.",
        columns: [
          { key: "name", label: "Name" },
          { key: "phone", label: "Phone" },
          { key: "email", label: "Email" },
          { key: "city", label: "City" },
          { key: "address", label: "Address" },
          { key: "pincode", label: "PIN" },
          { key: "platform", label: "Platform" },
          { key: "registered", label: "Registered" },
          { key: "referral", label: "Referral" },
          { key: "bookings", label: "Bookings", align: "right" },
          { key: "spend", label: "Spend", align: "right" },
          { key: "statusLabel", label: "Status" },
        ],
        rows: await usersAsCustomers(true),
        collection: "users",
        readOnly: true,
      };
    case "customer-complaints": {
      const rows = await all<{ id: string; customer: string; provider: string; issue: string; booking: string; status: string; createdAt: number }>("complaints");
      return {
        title: "Customer Complaints",
        description: "Support tickets raised by customers.",
        columns: [
          { key: "id", label: "Ticket" },
          { key: "customer", label: "Customer" },
          { key: "provider", label: "Provider" },
          { key: "issue", label: "Issue" },
          { key: "booking", label: "Booking" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((c) => ({ ...c, time: dateFmt(c.createdAt) })),
        collection: "complaints",
        fields: [
          { key: "customer", label: "Customer", help: "Shikayat karne wale customer ka naam ya phone (+91…)." },
          { key: "provider", label: "Provider", help: "Jis provider ke khilaf shikayat hai uska naam. Na pata ho to “—" },
          { key: "issue", label: "Issue", type: "textarea", help: "Customer ne kya bataya — jaise “service time par nahi aayi”. Support yahi dekhta hai." },
          { key: "booking", label: "Booking id", help: "Related booking ka id, jaise BKG-10245. Table ke Bookings section me mil jayega." },
          { key: "status", label: "Status", type: "select", options: ["Open", "Escalated", "Resolved"], help: "Open = abhi handle nahi hua. Escalated = senior ko bheja. Resolved = kaam ho gaya." },
        ],
        kpis: [
          { label: "Open", value: String(rows.filter((c) => c.status === "Open").length) },
          { label: "Total", value: String(rows.length) },
        ],
      };
    }

    /* PROVIDERS --------------------------------------------------- */
    case "service-providers":
    case "provider-details": {
      const detail = slug === "provider-details";
      const rows = providers.map((p) => {
        const base = {
          id: p.id,
          name: p.name,
          phone: String(p.phone ?? "—"),
          service: (p.services ?? []).map(serviceName).join(", ") || "—",
          area: p.city || "—",
          rating: Number(p.rating ?? 0).toFixed(1),
          jobs: p.jobs ?? 0,
          wallet: inr(walletOf(p.id)),
          status: p.status ?? "Offline",
          kyc: p.kycStatus ?? "Pending",
          tier: p.tier === "premium" ? "premium" : "regular",
          tierLabel: p.tier === "premium" ? "Premium" : "Regular",
          // raw values for the edit form (display columns pick their own keys)
          city: p.city || "",
          services: (p.services ?? []).join(", "),
          lat: Number(p.lat ?? 0),
          lng: Number(p.lng ?? 0),
          hourlyRate: Number(p.hourlyRate ?? 0),
          experience: Number(p.experience ?? 0),
          kycStatus: p.kycStatus ?? "Pending",
          policeVerified: p.policeVerified ? "true" : "false",
          verified: p.verified ? "true" : "false",
          profilePhoto: p.profilePhoto ?? "",
          email: p.email ?? "",
          emergencyContact: p.emergencyContact ?? "",
          upiId: p.upiId ?? "",
          upiQrCode: p.upiQrCode ?? "",
          docAadhaar: p.docAadhaar ?? "",
          docDrivingLicence: p.docDrivingLicence ?? "",
          docPoliceVerification: p.docPoliceVerification ?? "",
          docAddressProof: p.docAddressProof ?? "",
        };
        return detail
          ? { ...base, police: p.policeVerified ? "Verified" : "No", hourly: inr(p.hourlyRate ?? 0) }
          : base;
      });
      return {
        title: detail ? "Provider Details" : "Service Providers",
        description: detail
          ? "Deep profile: police verification, experience, rates and workload."
          : "Providers onboarded by the company — nobody self-registers.",
        columns: detail
          ? [
              { key: "profilePhoto", label: "Photo" },
              { key: "name", label: "Provider" },
              { key: "tierLabel", label: "Tier" },
              { key: "phone", label: "Phone" },
              { key: "service", label: "Services" },
              { key: "police", label: "Police" },
              { key: "experience", label: "Exp. (yrs)" },
              { key: "rating", label: "Rating", align: "right" },
              { key: "hourly", label: "Hourly", align: "right" },
              { key: "kyc", label: "KYC" },
            ]
          : [
              { key: "profilePhoto", label: "Photo" },
              { key: "name", label: "Provider" },
              { key: "service", label: "Services" },
              { key: "area", label: "Area" },
              { key: "rating", label: "Rating", align: "right" },
              { key: "jobs", label: "Jobs", align: "right" },
              { key: "wallet", label: "Wallet", align: "right" },
              { key: "kyc", label: "KYC" },
              { key: "status", label: "Status" },
            ],
        rows,
        collection: "providers",
        fields: [
          { key: "name", label: "Provider name", required: true, help: "Provider ka poora naam — user ko accept ke baad yahi dikhta hai. Koi provider khud register nahi karta, sirf aap yahan se add karte hain." },
          { key: "phone", label: "Phone (+91…)", required: true, help: "10 digit Indian number, jaise +919876543210 — OTP aur notifications yahin jate hain." },
          { key: "email", label: "Email", help: "Provider ka email — ID card aur public verification page par dikhta hai." },
          { key: "emergencyContact", label: "Emergency contact no.", help: "Emergency me contact karne ke liye number — Provider ID card par print hota hai." },
          { key: "tier", label: "Provider tier", type: "select", options: ["regular", "premium"], default: "regular", help: "premium = branded Premium salon/Pro; wo Premium rate charge karta hai aur customer ko Premium badge dikhta hai. regular = base rate. Ye choice customer ke filter aur dispatch ko chalti hai." },
          { key: "services", label: "Kaunsi service dega", help: "Service ke slug id (jaise kitchen-cleaning), multiple ho to comma se alag: kitchen-cleaning, utensils. Ye IDs Services section ki table me milti hain." },
          { key: "city", label: "Area / city", help: "Provider kahan ka hai — jaise “Malviya Nagar, Jaipur”. Map par isi ke aas-paas wo dikhta hai." },
          { key: "lat", label: "Latitude", type: "number", help: "Map ki exact location (decimal, jaise 26.8467). Google Maps par location right-click karke mil jata hai." },
          { key: "lng", label: "Longitude", type: "number", help: "Map ki exact location (decimal, jaise 75.7836). 2–3 km radius ka hisaab isi se hota hai." },
          { key: "hourlyRate", label: "Hourly rate ₹", type: "number", help: "Ye rate user ko accept ke baad dikhta hai. Sirf number daalein." },
          { key: "experience", label: "Experience (yrs)", type: "number", help: "Saal ka anubhav — profile card par “X yrs” likha aata hai." },
          { key: "profilePhoto", label: "Provider photo", type: "image", help: "Admin upload kare — customer ko provider accept karne ke baad yahi photo dikhti hai." },
          { key: "upiId", label: "UPI ID", help: "Provider ka UPI ID (jaise name@bank). Isi UPI ID se customer ke liye exact payable amount wala QR banta hai." },
          { key: "upiQrCode", label: "UPI QR Code", type: "image", help: "Provider ka UPI QR yahan upload karein. Customer UPI payment choose karte hi yahi QR aur payable amount dikhega; Provider App/Web par bhi apna QR dikhega." },
          { key: "docAadhaar", label: "Aadhaar card", type: "file", help: "Aadhaar card ki photo ya PDF upload karein (max 5 MB)." },
          { key: "docDrivingLicence", label: "Driving licence", type: "file", help: "Driving licence ki photo ya PDF upload karein." },
          { key: "docPoliceVerification", label: "Police verification certificate", type: "file", help: "Police verification certificate. Police verified on hone par customer ise booking me dekh sakta hai." },
          { key: "docAddressProof", label: "Address proof", type: "file", help: "Address proof (bijli ka bill / rent agreement) upload karein." },
          { key: "kycStatus", label: "KYC", type: "select", options: ["Pending", "Verified", "Rejected"], help: "Documents check karne ke baad: Verified = kaam shuru kar sakta hai; Pending = ruk jata hai; Rejected = naya document mangwana hai." },
          { key: "policeVerified", label: "Police verified", type: "toggle", help: "On sirf tab jab police verification certificate check ho chuka ho — user ko badge dikhta hai (galti se on mat karna)." },
          { key: "verified", label: "Platform verified", type: "toggle", help: "On = Kaamdaar ka blue verified badge user ko dikhega." },
          { key: "status", label: "Status", type: "select", options: ["Online", "Offline"], help: "Online = abhi booking accept kar sakta hai. Offline = usko dispatch notification nahi jayega." },
        ],
        kpis: [
          { label: "Total providers", value: String(providers.length) },
          { label: "Online now", value: String(providers.filter((p) => p.status === "Online").length) },
          { label: "KYC pending", value: String(providers.filter((p) => (p.kycStatus ?? "Pending") === "Pending").length) },
        ],
      };
    }
    case "kyc-queue": {
      const rows = providers
        .filter((p) => (p.kycStatus ?? "Pending") !== "Verified")
        .map((p) => ({
          id: p.id,
          name: p.name,
          phone: String(p.phone ?? "—"),
          service: (p.services ?? []).map(serviceName).join(", ") || "—",
          kyc: p.kycStatus ?? "Pending",
          submitted: dateFmt(p.createdAt ?? Date.now()),
          // raw values for the KYC edit form
          kycStatus: p.kycStatus ?? "Pending",
          verified: p.verified ? "true" : "false",
          profilePhoto: p.profilePhoto ?? "",
          docAadhaar: p.docAadhaar ?? "",
          docDrivingLicence: p.docDrivingLicence ?? "",
          docPoliceVerification: p.docPoliceVerification ?? "",
          docAddressProof: p.docAddressProof ?? "",
        }));
      return {
        title: "KYC Queue",
        description: "Providers awaiting document verification before going live.",
        columns: [
          { key: "name", label: "Provider" },
          { key: "phone", label: "Phone" },
          { key: "service", label: "Services" },
          { key: "kyc", label: "Status" },
          { key: "submitted", label: "Added" },
        ],
        rows,
        collection: "providers",
        fields: [
          { key: "kycStatus", label: "KYC decision", type: "select", options: ["Pending", "Verified", "Rejected"], help: "Documents dekh kar final decision: Verified hi karne par provider live ho jata hai. Ye queue sirf unnon ki hai jinka abhi verify nahi hua." },
          { key: "profilePhoto", label: "Provider photo", type: "image", help: "Provider ki profile photo upload karein." },
          { key: "docAadhaar", label: "Aadhaar card", type: "file", help: "Aadhaar card ki photo ya PDF." },
          { key: "docDrivingLicence", label: "Driving licence", type: "file", help: "Driving licence ki photo ya PDF." },
          { key: "docPoliceVerification", label: "Police verification certificate", type: "file", help: "Police verification certificate." },
          { key: "docAddressProof", label: "Address proof", type: "file", help: "Address proof document." },
          { key: "verified", label: "Platform verified", type: "toggle", help: "KYC ke saath platform badge bhi dena ho to on karein." },
        ],
        kpis: [
          { label: "Pending", value: String(rows.filter((r) => r.kyc === "Pending").length) },
          { label: "Rejected", value: String(rows.filter((r) => r.kyc === "Rejected").length) },
        ],
      };
    }
    case "provider-payouts": {
      const rows = await all<{ id: string; provider: string; jobs: number; amount: number; mode: string; status: string; date: string; createdAt: number }>("payouts");
      return {
        title: "Provider Payouts",
        description: "Withdrawal requests after the commission deduction.",
        columns: [
          { key: "provider", label: "Provider" },
          { key: "jobs", label: "Jobs", align: "right" },
          { key: "amountLabel", label: "Amount", align: "right" },
          { key: "mode", label: "Mode" },
          { key: "status", label: "Status" },
          { key: "date", label: "Date" },
        ],
        rows: rows.map((r) => ({ ...r, amountLabel: inr(r.amount) })),
        collection: "payouts",
        fields: [
          { key: "provider", label: "Provider", help: "Jisko payout ja raha hai — provider ka naam (Service Providers section se)." },
          { key: "jobs", label: "Jobs settled", type: "number", help: "Is payout me kitne completed services cover ho rahi hain. Sirf number." },
          { key: "amount", label: "Amount ₹", type: "number", help: "Sirf number daalein, jaise 2500 (₹ apne aap lag jayega). Ye wallet se kaat ke provider ko jata hai." },
          { key: "mode", label: "Mode", type: "select", options: ["UPI", "Bank"], help: "Paise kaise bheje gaye — UPI transfer ya bank NEFT." },
          { key: "status", label: "Status", type: "select", options: ["Processing", "Paid"], help: "Processing = order placed, abhi paisa nahi gaya. Paid = transfer ho chuka hai." },
          { key: "date", label: "Date", help: "Payout ki tarikh, jaise 30 Oct 2026." },
        ],
        kpis: [
          { label: "Total payouts", value: String(rows.length) },
          { label: "Processing", value: String(rows.filter((r) => r.status === "Processing").length) },
        ],
      };
    }
    case "reviews": {
      const rows = await all<{ id: string; author: string; service: string; rating: number; text: string; createdAt: number }>("reviews");
      const avg = rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : 0;
      return {
        title: "Reviews",
        description: "Ratings customers left after completed bookings.",
        columns: [
          { key: "author", label: "Customer" },
          { key: "service", label: "Service" },
          { key: "ratingLabel", label: "Rating", align: "right" },
          { key: "text", label: "Review" },
        ],
        rows: rows.map((r) => ({ ...r, ratingLabel: `${Number(r.rating).toFixed(1)} ⭐` })),
        collection: "reviews",
        fields: [
          { key: "author", label: "Customer", help: "Review dene wale customer ka naam — site par yahi dikhta hai." },
          { key: "service", label: "Service", help: "Kaunsi service par review diya — jaise “Kitchen Cleaning”." },
          { key: "rating", label: "Rating (1–5)", type: "number", required: true, help: "1 se 5 ka number, jaise 4 ya 5. Site par stars me badal kar dikhta hai." },
          { key: "text", label: "Review", type: "textarea", full: true, help: "Customer ka feedback text — detail page par “Recent Reviews” me dikhta hai." },
        ],
        kpis: [
          { label: "Avg rating", value: rows.length ? `${avg.toFixed(1)} ⭐` : "—" },
          { label: "Reviews", value: String(rows.length) },
        ],
      };
    }

    /* SERVICES ---------------------------------------------------- */
    case "subcategories": {
      const rows = await all<{ id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number }>("subcategories");
      const categoryOptions = (await all<{ id: string; name: string; active?: boolean }>("categories"))
        .filter((c) => c.active !== false)
        .map((c) => ({ value: c.id, label: c.name }));
      return {
        title: "Subcategories",
        description: "Manage the service groups nested under each main category.",
        columns: [
          { key: "name", label: "Subcategory" },
          { key: "categoryName", label: "Main category" },
          { key: "icon", label: "Icon" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((r) => ({ ...r, status: r.active === false ? "Hidden" : "Active", active: r.active === false ? "false" : "true" })),
        collection: "subcategories",
        fields: [
          { key: "name", label: "Subcategory name (English)", required: true },
          { key: "nameHi", label: "Subcategory name (Hindi)" },
          { key: "categoryId", label: "Main category", type: "select", options: categoryOptions, required: true },
          { key: "categoryName", label: "Category display name" },
          { key: "icon", label: "Icon", type: "select", options: ICON_NAMES },
          { key: "order", label: "Display order", type: "number" },
          { key: "active", label: "Visible", type: "toggle" },
        ],
      };
    }
    case "categories": {
      const rows = await all<{ id: string; name: string; nameHi?: string; icon?: string; active: boolean; order: number }>("categories");
      return {
        title: "Categories",
        description: "Top-level categories on the customer site.",
        columns: [
          { key: "name", label: "Category (English)" },
          { key: "nameHi", label: "Category (Hindi)" },
          { key: "icon", label: "Icon" },
          { key: "order", label: "Order", align: "right" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((c) => ({
          ...c,
          active: c.active ? "true" : "false", // raw for the edit toggle
          status: c.active ? "Active" : "Hidden", // displayed
        })),
        collection: "categories",
        fields: [
          { key: "name", label: "Category name (English)", required: true, help: "Customer-facing English category name." },
          { key: "nameHi", label: "Category name (Hindi)", help: "Hindi translation shown alongside the English category name." },
          { key: "icon", label: "Category icon", type: "select", options: ICON_NAMES },
          { key: "order", label: "Order (display order)", type: "number", help: "Site par kis order me dikhani hai — 1 = sabse pehle (top). Nayi category ke liye sabse bada number + 1 daal dein (jaise maujuda 3 hain to 4). Number chhota = upar, bada = neeche." },
          { key: "active", label: "Visible", type: "toggle", help: "On = category site par dikh rahi hai. Off = category aur uski saari services customer ko nahi dikhengi." },
        ],
      };
    }
    case "services":
    case "sub-services": {
      const allServices = await all<ServiceRow>("services");
      const catRows = await all<{ name: string; active: boolean }>("categories");
      const subRows = await all<{ id: string; name: string; categoryId?: string; categoryName?: string }>("subcategories");
      // Category dropdown = admin categories ∪ categories already in use
      const categoryOptions = [
        ...new Set([
          ...catRows.map((c) => c.name),
          ...allServices.map((s) => s.category),
        ].filter(Boolean)),
      ]
        .sort()
        .map((name) => ({ value: name, label: name }));
      const subcategoryOptions = subRows
        .map((sc) => ({ value: sc.id, label: `${sc.name}${sc.categoryName ? ` (${sc.categoryName})` : ""}` }))
        .sort((a, b) => a.label.localeCompare(b.label));
      // Parent dropdown = main services only (a sub-service can't nest)
      const parentOptions = allServices
        .filter((s) => !s.parent)
        .map((s) => ({ value: s.id, label: `${s.name} (${s.id})` }));

      const rows = (slug === "sub-services" ? allServices.filter((s) => s.parent) : allServices.filter((s) => !s.parent)).map((s) => ({
        id: s.id,
        name: s.name,
        nameHi: s.nameHi ?? "",
        category: s.parent || s.category,
        subcategoryId: s.subcategoryId ?? "",
        price: Number(s.price ?? 0), // raw for the edit form
        priceLabel: inr(s.price ?? 0), // displayed
        premiumPrice: Number(s.premiumPrice ?? 0),
        premiumPriceLabel: Number(s.premiumPrice) > 0 ? inr(Number(s.premiumPrice)) : "—",
        duration: s.duration ?? "—",
        tagline: s.tagline ?? "",
        description: s.description ?? "",
        unit: s.unit ?? "per task",
        deliveryMode: s.deliveryMode === "online" ? "online" : "onsite",
        parent: s.parent ?? "",
        includes: (s.includes ?? []).join("\n"), // raw list for the form
        excludes: (s.excludes ?? []).join("\n"),
        slots: (s.slots ?? []).join(","),
        icon: s.icon ?? "",
        image: s.image ?? "",
        popular: s.popular ? "true" : "false",
        order: Number(s.order ?? 0),
        providers: providers.filter((p) => (p.services ?? []).includes(s.id)).length,
        status: s.active === false ? "Hidden" : "Active",
        active: s.active === false ? "false" : "true", // raw for the edit toggle
      }));
      return {
        title: slug === "sub-services" ? "Sub Services" : "Services",
        description:
          slug === "sub-services"
            ? "Granular tasks booked under a parent service."
            : "The live catalogue customers search and book — changes show on the website immediately.",
        columns: [
          { key: "name", label: "Service" },
          { key: "nameHi", label: "Hindi name" },
          { key: "category", label: slug === "sub-services" ? "Parent" : "Category" },
          { key: "priceLabel", label: "Regular", align: "right" },
          { key: "premiumPriceLabel", label: "Premium", align: "right" },
          { key: "duration", label: "Duration" },
          { key: "deliveryMode", label: "Mode" },
          { key: "providers", label: "Providers", align: "right" },
          { key: "status", label: "Status" },
        ],
        rows,
        collection: "services",
        fields: [
          { key: "name", label: "Service name (English)", required: true, help: "Customer ko jo dikhana hai — jaise “Kitchen Cleaning”. URL slug (link) naam se hi ban jayega." },
          { key: "nameHi", label: "Service name (Hindi)", help: "Hindi title auto-translate ho jayega; aap chahein to edit kar sakte hain." },
          { key: "category", label: "Category", type: "select", options: categoryOptions, required: true, help: "Sirf wahi categories dropdown me aati hain jo aapne Categories section me add ki hain. Nayi category chahiye to pehle Categories → Add karein, phir yahan refresh karke choose karein." },
          { key: "subcategoryId", label: "Subcategory", type: "select", options: subcategoryOptions, help: "Optional. Subcategory name se choose karein; ID auto-save hoga." },
          { key: "tagline", label: "Tagline", help: "Ek chhoti selling line — card par naam ke neeche dikhti hai. Optional." },
          { key: "description", label: "Description", type: "textarea", full: true, help: "Service detail page par puri jankari. Kya hota hai is service me, kaise karte hain." },
          { key: "includes", label: "Kya shamil hai (Includes)", type: "list", help: "Ek point per line. Booking box aur detail page par green ticks me dikhta hai. Jaise: “Platform and sink” / “Hob and chimney exterior”." },
          { key: "excludes", label: "Kya shamil nahi (Excludes)", type: "list", help: "Ek point per line. Customer ko pehle se bata dein ki service me kya nahi aata (red crosses me dikhta hai)." },
          { key: "premiumPrice", label: "Premium price ₹", type: "number", help: "Premium Providers is service ke liye ye rate charge karte hain (branded rate). Khaali chhodein to Premium Pro bhi base price hi lega." },
          { key: "price", label: "Regular price ₹", type: "number", required: true, help: "Sirf number, jaise 349 — site par “₹349 se shuru” dikh jayega. Commission (10%) ye nahi hai — ye customer ko lagta hai." },
          { key: "unit", label: "Price kis par", type: "select", options: ["per task", "per hour", "per visit"], default: "per task", help: "per task = ek poora kaam; per hour = ghante ke; per visit = har visit par. Rate ke saath wahi likhta hai." },
          { key: "duration", label: "Duration", type: "select", options: ["30 min", "45 min", "60 min", "90 min", "120 min", "180 min"], help: "Kitna time lagta hai — card par clock icon ke saath dikhta hai." },
          { key: "deliveryMode", label: "Service mode", type: "select", options: ["onsite", "online"], default: "onsite", help: "onsite = Pro customer ke address par jayega. online = live video class (teacher web/app se class chalayega; customer ko nearby location ki zarurat nahi)." },
          { key: "slots", label: "Duration slots (hourly service ke liye)", type: "multiselect", options: ["30 minutes", "1 hour", "1.5 hours", "2 hours", "3 hours"], help: "Optional. Customer jo options chun sake — multiple select kar sakte hain. Detail page par chips ban jate hain." },
          { key: "icon", label: "Icon", type: "select", options: ICON_NAMES, help: "Service card ka icon (image na di ho to yahi dikhta hai). Image di to image hi upar rahegi." },
          { key: "image", label: "Image URL (optional)", help: "Poori image link https:// se — card aur detail page par wahi image dikhegi. Na di to colored icon tile dikhega." },
          { key: "parent", label: "Parent service (sirf Sub Service ke liye)", type: "select", options: parentOptions, help: "Agar ye Sub Service hai to apni main service choose karein (dropdown me sabhi services hain). Main service banane par khaali chhodein." },
          { key: "order", label: "Order (display order)", type: "number", help: "Site par kis order me dikhani hai — 1 sabse upar/pehle. Naye service ke liye sabse bada number + 1 daal dein (jaise pehle 20 hain to 21)." },
          { key: "popular", label: "Popular (home page par)", type: "toggle", help: "On = ye service home page ke “Popular Services” grid me top par aayegi." },
          { key: "active", label: "Live on site", type: "toggle", help: "On = service site par dikh rahi hai aur book ho rahi hai. Off = turat chhap jayegi (delete ki zarurat nahi)." },
        ],
        kpis: [
          { label: "Services", value: String(allServices.filter((s) => !s.parent).length) },
          { label: "Sub services", value: String(allServices.filter((s) => s.parent).length) },
          { label: "Live", value: String(allServices.filter((s) => s.active !== false).length) },
        ],
      };
    }
    case "pricing-commission": {
      const rate = await commissionRate();
      const rows = await all<{ id: string; name: string; price: number; active?: boolean }>("services");
      return {
        title: "Pricing & Commission",
        description: `Base prices and the fixed ${rate}% company commission.`,
        columns: [
          { key: "name", label: "Service" },
          { key: "base", label: "Base price", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "providerShare", label: "Provider gets", align: "right" },
          { key: "minWallet", label: "Min wallet", align: "right" },
        ],
        rows: rows.map((s) => ({
          id: s.id,
          name: s.name,
          price: Number(s.price ?? 0), // raw for the edit form
          base: inr(s.price ?? 0),
          commission: `${rate}% = ${inr(((s.price ?? 0) * rate) / 100)}`,
          providerShare: inr((s.price ?? 0) * (1 - rate / 100)),
          minWallet: inr(200),
        })),
        collection: "services",
        noAdd: true,
        noDelete: true,
        fields: [
          { key: "name", label: "Service name", readonly: true, help: "Naam yahan se nahi badalta — Services section me badlein." },
          { key: "price", label: "Base price ₹", type: "number", required: true, help: `Customer ko lagna wala rate (sirf number, jaise 349). Site par turat update ho jayega. Commission (${rate}%) apne aap is par lagta hai — provider ko uske baad milta hai.` },
        ],
        kpis: [
          { label: "Services priced", value: String(rows.length) },
          { label: "Commission rate", value: `${rate}%` },
        ],
      };
    }

    /* FINANCE ----------------------------------------------------- */
    case "invoices": {
      const rows = done.map((b) => ({
        id: bookingCode(b.id),
        customer: (() => { const u = users.find((x) => x.id === b.userId); return u ? fullName(u) || u.phone : b.userId; })(),
        service: b.serviceName,
        amount: inr(b.amount),
        commission: inr(b.commission ?? 0),
        status: b.paymentMethod ? "Paid" : "Pending",
        date: dateFmt(b.completedAt ?? b.createdAt),
      }));
      return {
        title: "Invoices",
        description: "Generated from completed bookings — amount and commission split.",
        columns: [
          { key: "id", label: "Booking" },
          { key: "customer", label: "Customer" },
          { key: "service", label: "Service" },
          { key: "amount", label: "Amount", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "status", label: "Status" },
          { key: "date", label: "Date" },
        ],
        rows,
        readOnly: true,
        kpis: [
          { label: "Invoices", value: String(rows.length) },
          { label: "Revenue", value: inr(done.reduce((s, b) => s + b.amount, 0)) },
        ],
      };
    }
    case "payments": {
      const paid = bookings
        .filter((b) => b.paymentMethod || b.paymentStatus === "reported" || b.paymentStatus === "verified")
        .sort((a, b) => (b.paymentReportedAt ?? b.paidAt ?? b.createdAt) - (a.paymentReportedAt ?? a.paidAt ?? a.createdAt));
      const collected = paid.filter((b) => b.paymentStatus === "verified" || Boolean(b.paidAt));
      const sum = (list: Booking[]) => Math.round(list.reduce((s, b) => s + Number(bookingBill(b).grandTotal || 0), 0) * 100) / 100;
      const cash = collected.filter((b) => b.paymentMethod === "cash");
      const upi = collected.filter((b) => b.paymentMethod === "upi");
      const gstTotal = collected.reduce((s, b) => s + Number(bookingBill(b).totalGst || 0), 0);
      const commissionTotal = collected.reduce((s, b) => s + Number(b.commission ?? 0), 0);
      const rows = paid.map((b) => {
        const bill = bookingBill(b);
        const status = b.paymentStatus === "verified" || b.paidAt ? "Verified"
          : b.paymentStatus === "reported" ? "Reported — pending Admin"
          : b.paymentStatus === "disputed" ? "Disputed"
          : b.paymentStatus === "selected" ? "Method selected" : "Unpaid";
        return {
          id: bookingCode(b.id),
          customer: (() => { const u = users.find((x) => x.id === b.userId); return u ? fullName(u) || u.phone : b.userId; })(),
          mode: b.paymentMethod === "upi" ? "UPI" : "Cash",
          base: inr(bill.taxableAmount),
          gst: inr(bill.totalGst),
          amount: inr(bill.grandTotal),
          reference: b.paymentReference || (b.paymentMethod === "cash" ? "Cash collected" : "—"),
          commission: inr(Number(b.commission ?? 0)),
          status,
          date: dateFmt(b.paymentReportedAt ?? b.paidAt ?? b.completedAt ?? b.createdAt),
        };
      });
      return {
        title: "Payments",
        description: "Cash vs UPI collections, GST collected and provider commission (10% of base price). Provider receives the full amount; commission is debited from the provider wallet.",
        columns: [
          { key: "id", label: "Booking" },
          { key: "customer", label: "Customer" },
          { key: "mode", label: "Mode" },
          { key: "base", label: "Base price", align: "right" },
          { key: "gst", label: "GST", align: "right" },
          { key: "amount", label: "Total paid", align: "right" },
          { key: "reference", label: "Payment ID / receipt" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "status", label: "Status" },
          { key: "date", label: "Date" },
        ],
        rows,
        readOnly: true,
        kpis: [
          { label: "Cash collected", value: inr(sum(cash)) },
          { label: "UPI collected", value: inr(sum(upi)) },
          { label: "Total collected", value: inr(sum(collected)) },
          { label: "GST collected", value: inr(gstTotal) },
          { label: "Commission (wallet)", value: inr(commissionTotal) },
          { label: "Pending reports", value: String(paid.filter((b) => b.paymentStatus === "reported" || b.paymentStatus === "disputed").length) },
        ],
      };
    }
    case "wallet-transactions": {
      const txns = await all<{ id: string; provider: string; providerId: string; kind: string; amount: number; balanceAfter: number; note: string; createdAt: number }>("walletTxns");
      return {
        title: "Wallet Transactions",
        description: "Every commission debit and recharge on provider wallets.",
        columns: [
          { key: "provider", label: "Provider" },
          { key: "kind", label: "Type" },
          { key: "note", label: "Note" },
          { key: "amount", label: "Amount", align: "right" },
          { key: "balanceAfter", label: "Wallet after", align: "right" },
          { key: "date", label: "Date" },
        ],
        rows: txns
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((t) => ({
            ...t,
            provider: t.provider || providers.find((p) => p.id === t.providerId)?.name || "Removed provider",
            kind: t.kind === "commission" ? "10% commission" : t.kind === "penalty" ? "No-show penalty" : "Recharge",
            amount: (t.amount < 0 ? "−" : "+") + inr(Math.abs(t.amount)),
            balanceAfter: inr(t.balanceAfter),
            date: dateFmt(t.createdAt),
          })),
        readOnly: true,
        kpis: [
          { label: "Ledger rows", value: String(txns.length) },
          { label: "Commission collected", value: inr(txns.filter((t) => t.kind === "commission").reduce((s, t) => s + Math.abs(t.amount), 0)) },
        ],
      };
    }
    case "commission-revenue": {
      const months = new Map<string, { bookings: number; gmv: number; commission: number }>();
      done.forEach((b) => {
        const key = new Date(b.completedAt ?? b.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
        const cur = months.get(key) ?? { bookings: 0, gmv: 0, commission: 0 };
        cur.bookings += 1;
        cur.gmv += b.amount;
        cur.commission += b.commission ?? 0;
        months.set(key, cur);
      });
      const rate = await commissionRate();
      return {
        title: "Commission & Revenue",
        description: `Company earnings — fixed ${rate}% of every completed service.`,
        columns: [
          { key: "month", label: "Month" },
          { key: "bookings", label: "Completed", align: "right" },
          { key: "gmv", label: "GMV", align: "right" },
          { key: "commission", label: "Commission", align: "right" },
          { key: "rate", label: "Rate", align: "right" },
        ],
        rows: [...months.entries()].map(([month, v]) => ({
          id: month,
          month,
          bookings: v.bookings,
          gmv: inr(v.gmv),
          commission: inr(v.commission),
          rate: `${rate}%`,
        })),
        readOnly: true,
        kpis: [
          { label: "Lifetime commission", value: inr(done.reduce((s, b) => s + (b.commission ?? 0), 0)) },
          { label: "Lifetime GMV", value: inr(done.reduce((s, b) => s + b.amount, 0)) },
        ],
      };
    }

    /* CMS & CONTENT ----------------------------------------------- */
    case "banners": {
      const rows = await all<{ id: string; title: string; placement: string; status: string; clicks: number; updatedAt: number }>("banners");
      return {
        title: "Banners",
        description: "Promotional banners across the customer app.",
        columns: [
          { key: "title", label: "Banner" },
          { key: "placement", label: "Placement" },
          { key: "status", label: "Status" },
          { key: "clicks", label: "Clicks", align: "right" },
          { key: "updated", label: "Updated" },
        ],
        rows: rows.map((b) => ({ ...b, updated: b.updatedAt ? dateFmt(b.updatedAt) : "—" })),
        collection: "banners",
        fields: [
          { key: "title", label: "Banner title", required: true, help: "Promo ka naam — sirf andar (admin) ke liye, jaise “Diwali Cleanathon”." },
          { key: "placement", label: "Placement", help: "Banner kahan dikhega — jaise “Home hero”, “Services top”. Ek jagah ka naam daalein." },
          { key: "status", label: "Status", type: "select", options: ["Active", "Scheduled", "Paused"], help: "Active = abhi chal raha. Scheduled = date aane par chalega. Paused = band." },
          { key: "clicks", label: "Clicks", type: "number", help: "Kitni baar click hua — normally khud update hota hai, manual chhod dein." },
        ],
      };
    }
    case "faqs": {
      const rows = await all<{ id: string; q: string; category: string; status: string; votes: number }>("faqs");
      return {
        title: "FAQs",
        description: "Help-centre questions shown to customers.",
        columns: [
          { key: "q", label: "Question" },
          { key: "category", label: "Category" },
          { key: "votes", label: "Helpful", align: "right" },
          { key: "status", label: "Status" },
        ],
        rows,
        collection: "faqs",
        fields: [
          { key: "q", label: "Question", required: true, help: "Customer ka sawal — jaise “Payment kaise karein?” Help page par yahi upar dikhta hai." },
          { key: "answer", label: "Answer", type: "textarea", full: true, required: true, help: "Sawal ka jawaab — simple bhasha me, 2–3 line. Customer isi ko padhta hai." },
          { key: "category", label: "Category", help: "Sawal kis section ka hai — jaise “Booking”, “Payment”, “Cancellation”. Help page par isi ke group me aata hai." },
          { key: "status", label: "Status", type: "select", options: ["Published", "Draft"], help: "Published = site par dikh raha. Draft = save kar rakha hai, abhi nahi dikh raha." },
          { key: "votes", label: "Helpful votes", type: "number", help: "Customer ne kitni baar “helpful” dabaya — sirf anka, manually badalne ki zarurat nahi." },
        ],
      };
    }

    /* NOTIFICATIONS & PAGES --------------------------------------- */
    case "notifications": {
      const rows = await all<{ id: string; title: string; message: string; userName: string; phone: string; platform: string; readAt?: number | null; createdAt: number }>("notifications");
      return {
        title: "Notifications",
        description: "Live system alerts, including every new customer registration from web and mobile app.",
        columns: [
          { key: "title", label: "Notification" },
          { key: "userName", label: "Customer" },
          { key: "phone", label: "Mobile" },
          { key: "platform", label: "Platform" },
          { key: "message", label: "Details" },
          { key: "status", label: "Read status" },
          { key: "created", label: "Received" },
        ],
        rows: rows.sort((a, b) => b.createdAt - a.createdAt).map((n) => ({ id: n.id, title: n.title, message: n.message, userName: n.userName, phone: n.phone, platform: n.platform, status: n.readAt ? "Read" : "New", created: n.createdAt ? new Date(n.createdAt).toLocaleString("en-IN") : "—" })),
        readOnly: true,
      };
    }
    case "pages": {
      const rows = await all<{ id: string; title: string; slug: string; status: string; updatedAt: number }>("pages");
      return {
        title: "Pages",
        description: "Static pages served by the website.",
        columns: [
          { key: "title", label: "Page" },
          { key: "slug", label: "Slug" },
          { key: "status", label: "Status" },
          { key: "updated", label: "Updated" },
        ],
        rows: rows.map((p) => ({ ...p, updated: p.updatedAt ? dateFmt(p.updatedAt) : "—" })),
        collection: "pages",
        fields: [
          { key: "title", label: "Page title", required: true, help: "Page ka naam — browser tab par aur page ke top par yahi dikhta hai." },
          { key: "slug", label: "Slug (URL path)", required: true, help: "Page ka link — / se shuru, jaise /about ya /offers. Yahi link banega website par." },
          { key: "status", label: "Status", type: "select", options: ["Published", "Draft"], help: "Published = page link par khul raha. Draft = abhi nahi khulega." },
        ],
      };
    }

    /* REPORTS & ANALYTICS ----------------------------------------- */
    case "reports": {
      const rows = [
        { id: "bookings30", report: "Bookings — last 30 days", rows: bookings.filter((b) => b.createdAt >= monthAgo).length, format: "CSV", lastRun: "live" },
        { id: "completed", report: "Completed services", rows: done.length, format: "PDF", lastRun: "live" },
        { id: "commission", report: "Commission reconciliation", rows: done.length, format: "XLSX", lastRun: "live" },
        { id: "kyc", report: "KYC compliance", rows: providers.filter((p) => (p.kycStatus ?? "Pending") !== "Verified").length, format: "PDF", lastRun: "live" },
      ];
      return {
        title: "Reports",
        description: "Exports computed from live data — row counts update as bookings happen.",
        columns: [
          { key: "report", label: "Report" },
          { key: "rows", label: "Rows", align: "right" },
          { key: "format", label: "Format" },
          { key: "lastRun", label: "Last run" },
        ],
        rows,
        readOnly: true,
      };
    }
    case "insights": {
      const rows: Array<Record<string, string | number>> = [];
      if (bookings.length > 0) {
        const byArea = new Map<string, number>();
        bookings.forEach((b) => {
          const a = [b.address?.label, b.address?.city].filter(Boolean).join(", ");
          if (a) byArea.set(a, (byArea.get(a) ?? 0) + 1);
        });
        const topArea = [...byArea.entries()].sort((a, b) => b[1] - a[1])[0];
        const bySvc = new Map<string, number>();
        bookings.forEach((b) => bySvc.set(b.serviceName, (bySvc.get(b.serviceName) ?? 0) + 1));
        const topSvc = [...bySvc.entries()].sort((a, b) => b[1] - a[1])[0];
        if (topArea) rows.push({ id: "area", insight: `Highest demand: ${topArea[0]}`, area: topArea[0], confidence: "High", action: "Prioritise supply" });
        if (topSvc) rows.push({ id: "service", insight: `Most booked service: ${topSvc[0]} (${topSvc[1]})`, area: "All", confidence: "High", action: "Scale provider onboarding" });
        rows.push({ id: "cancel", insight: `Cancellation rate: ${Math.round((cancelled.length / bookings.length) * 1000) / 10}%`, area: "All", confidence: "Medium", action: cancelled.length ? "Review cancellation reasons" : "Maintain" });
        rows.push({ id: "providers", insight: `${providers.length} providers serving ${bookings.length} bookings`, area: "All", confidence: "High", action: providers.length * 20 < bookings.length ? "Onboard more providers" : "Balanced" });
      }
      return {
        title: "Insights",
        description: "Observations computed from your real bookings — they appear as data comes in.",
        columns: [
          { key: "insight", label: "Insight" },
          { key: "area", label: "Area" },
          { key: "confidence", label: "Confidence" },
          { key: "action", label: "Suggested action" },
        ],
        rows,
        readOnly: true,
      };
    }

    /* GST, COUPONS & SERVICE AREAS -------------------------------- */
    case "coupons": {
      const rows = await all<Record<string, unknown>>("coupons");
      const asList = (v: unknown) => Array.isArray(v) ? v.join(", ") : String(v ?? "");
      return {
        title: "Coupons",
        description: "Create and manage discount coupons. Discounts are validated and applied on the server.",
        columns: [
          { key: "code", label: "Code" },
          { key: "name", label: "Name" },
          { key: "discount", label: "Discount" },
          { key: "minOrderLabel", label: "Min order", align: "right" },
          { key: "maxDiscountLabel", label: "Max discount", align: "right" },
          { key: "usage", label: "Used / limit" },
          { key: "validToLabel", label: "Valid until" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((r) => ({
          ...r,
          discount: r.type === "fixed" ? inr(Number(r.value ?? 0)) : `${Number(r.value ?? 0)}%`,
          minOrder: Number(r.minOrder ?? 0),
          minOrderLabel: Number(r.minOrder ?? 0) > 0 ? inr(Number(r.minOrder)) : "—",
          maxDiscount: Number(r.maxDiscount ?? 0),
          maxDiscountLabel: Number(r.maxDiscount ?? 0) > 0 ? inr(Number(r.maxDiscount)) : "—",
          usage: `${Number(r.usedCount ?? 0)} / ${Number(r.usageLimit ?? 0) > 0 ? Number(r.usageLimit) : "∞"}`,
          validFrom: String(r.validFrom ?? ""),
          validTo: String(r.validTo ?? ""),
          validToLabel: String(r.validTo ?? "—"),
          applicableServices: Array.isArray(r.applicableServices) ? r.applicableServices.join("\n") : String(r.applicableServices ?? ""),
          applicableCategories: Array.isArray(r.applicableCategories) ? r.applicableCategories.join("\n") : String(r.applicableCategories ?? ""),
          active: r.active === false ? "false" : "true",
          status: r.active === false ? "Inactive" : "Active",
        })),
        collection: "coupons",
        fields: [
          { key: "code", label: "Coupon code", required: true, help: "Customer enters this code at checkout, e.g. WELCOME10." },
          { key: "name", label: "Coupon name", help: "Display name shown with the discount." },
          { key: "description", label: "Description", type: "textarea", full: true },
          { key: "type", label: "Discount type", type: "select", options: ["percent", "fixed"], default: "percent", required: true, help: "percent = % of subtotal; fixed = flat rupee amount." },
          { key: "value", label: "Discount value", type: "number", required: true, help: "10 for 10% or 50 for ₹50 flat." },
          { key: "minOrder", label: "Minimum booking amount ₹", type: "number" },
          { key: "maxDiscount", label: "Maximum discount ₹", type: "number", help: "0 = no cap." },
          { key: "validFrom", label: "Valid from (YYYY-MM-DD)" },
          { key: "validTo", label: "Valid until (YYYY-MM-DD)" },
          { key: "usageLimit", label: "Usage limit", type: "number", help: "0 = unlimited." },
          { key: "usedCount", label: "Times used", type: "number" },
          { key: "applicableServices", label: "Applicable service IDs", type: "list", help: "Optional. One service ID per line. Blank = all services." },
          { key: "applicableCategories", label: "Applicable categories", type: "list", help: "Optional. One category name per line. Blank = all categories." },
          { key: "active", label: "Active", type: "toggle" },
        ],
        kpis: [
          { label: "Coupons", value: String(rows.length) },
          { label: "Active", value: String(rows.filter((r) => r.active !== false).length) },
        ],
      };
    }
    case "coupon-ads": {
      const rows = await all<Record<string, unknown>>("couponAds");
      return {
        title: "Coupon Advertisements",
        description: "Customer app ads. Choose the ad type, upload the image, GIF, carousel images or MP4 video, and pick the placement. Only active ads inside their date range are shown.",
        columns: [
          { key: "title", label: "Title" },
          { key: "adTypeLabel", label: "Type" },
          { key: "couponCode", label: "Coupon" },
          { key: "placement", label: "Placement" },
          { key: "startDate", label: "Start" },
          { key: "endDate", label: "End" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((r) => ({
          ...r,
          adType: String(r.adType ?? "image"),
          adTypeLabel: r.adType === "video" ? "Video" : r.adType === "gif" ? "GIF" : r.adType === "carousel" ? "Carousel" : "Image",
          active: r.active === false ? "false" : "true",
          status: r.active === false ? "Inactive" : "Active",
        })),
        collection: "couponAds",
        fields: [
          { key: "title", label: "Ad title", required: true },
          { key: "description", label: "Description", type: "textarea", full: true },
          { key: "adType", label: "Ad type", type: "select", options: ["image", "gif", "carousel", "video"], default: "image", required: true, help: "image = one photo; gif = animated GIF; carousel = two or more images that auto-slide; video = MP4 video." },
          { key: "image", label: "Image / GIF", type: "image", help: "Upload for image, GIF and carousel cover ads." },
          { key: "images", label: "Carousel images", type: "images", help: "Carousel ad ke liye 2 ya zyada images upload karein. App inhe auto-slide karega." },
          { key: "video", label: "Video (MP4)", type: "file", help: "Video ad ke liye MP4 upload karein (max 10 MB). App video ko loop mein chalayega." },
          { key: "couponCode", label: "Linked coupon code", help: "Optional. Codes shown on the ad." },
          { key: "placement", label: "Placement", type: "select", options: ["customer-home", "customer-web-home", "services", "category", "app-home", "checkout"], default: "customer-home", required: true },
          { key: "startDate", label: "Start date (YYYY-MM-DD)" },
          { key: "endDate", label: "End date (YYYY-MM-DD)" },
          { key: "active", label: "Active", type: "toggle" },
        ],
      };
    }
    case "service-areas": {
      const rows = await all<Record<string, unknown>>("serviceAreas");
      return {
        title: "Service Areas",
        description: "Active coverage configured centrally for website, apps and bookings.",
        columns: [
          { key: "city", label: "City" },
          { key: "district", label: "District" },
          { key: "state", label: "State" },
          { key: "country", label: "Country" },
          { key: "locality", label: "Locality" },
          { key: "pincode", label: "PIN" },
          { key: "radiusLabel", label: "Radius", align: "right" },
          { key: "status", label: "Status" },
        ],
        rows: rows.map((r) => ({
          ...r,
          radiusKm: Number(r.radiusKm ?? 50),
          radiusLabel: `${Number(r.radiusKm ?? 50)} km`,
          active: r.active === false ? "false" : "true",
          status: r.active === false ? "Inactive" : "Active",
        })),
        collection: "serviceAreas",
        fields: [
          { key: "country", label: "Country", default: "India", required: true },
          { key: "state", label: "State", required: true },
          { key: "district", label: "District" },
          { key: "city", label: "City" },
          { key: "locality", label: "Locality / area" },
          { key: "pincode", label: "PIN code" },
          { key: "lat", label: "Centre latitude", type: "number" },
          { key: "lng", label: "Centre longitude", type: "number" },
          { key: "radiusKm", label: "Coverage radius km", type: "number", default: "50" },
          { key: "active", label: "Active", type: "toggle" },
        ],
      };
    }
    case "gst-settings": {
      const rows = (await all<{ id: string; key: string; value: string; scope: string }>("settings"))
        .filter((s) => s.id.startsWith("gst_") || s.id === "cgst_rate" || s.id === "sgst_rate");
      const gst = await gstConfig();
      return {
        title: "GST & Tax Settings",
        description: `Current GST: ${gst.enabled ? `${gst.gstRate}% (CGST ${gst.cgstRate}% + SGST ${gst.sgstRate}%)` : "Disabled"}. Changes apply to new bookings.`,
        columns: [
          { key: "key", label: "Setting" },
          { key: "value", label: "Value" },
          { key: "scope", label: "Scope" },
        ],
        rows,
        collection: "settings",
        fields: [
          { key: "key", label: "Setting", readonly: true },
          { key: "value", label: "Value", required: true, help: "gst_enabled = true/false; gst_rate = 5; cgst_rate = 2.5; sgst_rate = 2.5." },
          { key: "scope", label: "Scope", readonly: true },
        ],
      };
    }
    case "gst-reports": {
      const summary = gstSummary(bookings, "monthly");
      return {
        title: "GST Reports",
        description: "Monthly GST summary from paid invoices. Export monthly, quarterly or annual reports as CSV, Excel or PDF from /api/admin/gst-report?period=monthly&format=csv.",
        columns: [
          { key: "period", label: "Period" },
          { key: "invoices", label: "Invoices", align: "right" },
          { key: "taxableAmount", label: "Taxable", align: "right" },
          { key: "cgst", label: "CGST", align: "right" },
          { key: "sgst", label: "SGST", align: "right" },
          { key: "totalGst", label: "Total GST", align: "right" },
          { key: "grandTotal", label: "Grand total", align: "right" },
        ],
        rows: summary.map((r, i) => ({ id: `${r.period}-${i}`, period: r.period, invoices: r.invoices, taxableAmount: inr(r.taxableAmount), cgst: inr(r.cgst), sgst: inr(r.sgst), totalGst: inr(r.totalGst), grandTotal: inr(r.grandTotal) })),
        readOnly: true,
        kpis: [
          { label: "Invoices", value: String(summary.reduce((s, r) => s + r.invoices, 0)) },
          { label: "Total GST", value: inr(summary.reduce((s, r) => s + r.totalGst, 0)) },
        ],
      };
    }

    /* SETTINGS ----------------------------------------------------- */
    case "admin-users": {
      const rows = (await all<Record<string, unknown>>("adminUsers")).map((row) => ({
        id: String(row.id ?? ""),
        name: String(row.name ?? ""),
        email: String(row.email ?? ""),
        role: String(row.role ?? ""),
        status: String(row.status ?? "Active"),
        lastSeen: String(row.lastSeen ?? ""),
      }));
      return {
        title: "Admin Users",
        description: "Back-office accounts with role-based access.",
        columns: [
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          { key: "role", label: "Role" },
          { key: "status", label: "Status" },
        ],
        rows,
        collection: "adminUsers",
        fields: [
          { key: "name", label: "Full name", required: true, help: "Andar login karne wale bandhe ka naam — topbar me wahi dikhta hai." },
          { key: "email", label: "Email (login id)", required: true, help: "Login ke liye email — jaise ops@kaamdaar.com. Isi se dashboard me enter karte hain." },
          { key: "role", label: "Role", type: "select", options: ["Super Admin", "Operations", "Finance", "Support"], help: "Super Admin = sab kuch. Operations = bookings/providers. Finance = payouts/invoices. Support = complaints/FAQs. Role ke hisaab se access milta hai." },
          { key: "status", label: "Status", type: "select", options: ["Active", "Suspended"], help: "Active = login kar sakta hai. Suspended = login band (bina delete kiye)." },
        ],
      };
    }
    case "roles-permissions": {
      const roleDefs: Array<{ role: string; scope: string; permissions: string[] }> = [
        { role: "Super Admin", scope: "Full platform access", permissions: ["*"] },
        { role: "Operations", scope: "Day-to-day operations", permissions: ["bookings", "customers", "providers", "services", "operations", "complaints"] },
        { role: "Finance", scope: "Payments & payouts", permissions: ["finance", "reports", "bookings", "customers", "providers"] },
        { role: "Support", scope: "Customer help desk", permissions: ["customers", "complaints", "cms", "operations"] },
      ];
      const adminRows = await all<{ role?: string; status?: string }>("adminUsers");
      const rows = roleDefs.map((r) => {
        const members = adminRows.filter((a) => String(a.role ?? "") === r.role);
        return {
          id: r.role,
          role: r.role,
          scope: r.scope,
          permissions: r.permissions.includes("*") ? "All sections (full access)" : r.permissions.join(", "),
          admins: members.length,
          active: members.filter((a) => String(a.status ?? "Active").toLowerCase() === "active").length,
        };
      });
      return {
        title: "Roles & Permissions",
        description: "What each admin role can access. Change an admin's role or permissions from Admin Users (Super Admin).",
        columns: [
          { key: "role", label: "Role" },
          { key: "scope", label: "Scope" },
          { key: "permissions", label: "Permissions" },
          { key: "admins", label: "Admins", align: "right" },
          { key: "active", label: "Active", align: "right" },
        ],
        rows,
        readOnly: true,
        kpis: [
          { label: "Roles", value: String(rows.length) },
          { label: "Admin accounts", value: String(adminRows.length) },
          { label: "Super Admin accounts", value: String(adminRows.filter((a) => String(a.role ?? "") === "Super Admin").length) },
        ],
      };
    }
    case "system-settings": {
      const rows = await all<{ id: string; key: string; value: string; scope: string }>("settings");
      return {
        title: "System Settings",
        description: "Billing, branding, theme colors and homepage copy. Changes appear across the customer site and admin after refresh.",
        columns: [
          { key: "key", label: "Setting" },
          { key: "value", label: "Value" },
          { key: "scope", label: "Scope" },
        ],
        rows,
        collection: "settings",
        fields: [
          { key: "key", label: "Setting", readonly: true, help: "Setting ka naam — yahan se nahi badalta." },
          { key: "value", label: "Value", required: true, help: "Nayi value — save karte hi poori site par lagu. Jaise “Company commission” = 10 (percent), “Minimum provider wallet” = 500 (₹)." },
          { key: "scope", label: "Scope", readonly: true, help: "Ye value kis cheez par asar karti hai (Billing / Discovery / Auth…)." },
        ],
      };
    }

    default:
      return null;
  }
}
