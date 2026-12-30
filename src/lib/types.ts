export type PriceUnit = "per task" | "per hour" | "per visit";
export type ServiceDeliveryMode = "onsite" | "online";

export interface Service {
  id: string; // slug
  name: string;
  category: string;
  categoryId?: string;
  subcategoryId?: string;
  nameHi?: string;
  categoryHi?: string;
  tagline: string;
  description: string;
  descriptionHi?: string;
  includes: string[];
  excludes: string[];
  duration: string;
  durationMinutes?: number;
  /** onsite = service at customer address; online = live video class/session. */
  deliveryMode?: ServiceDeliveryMode;
  price: number; // starting price in ₹
  unit: PriceUnit;
  popular?: boolean;
  slots?: string[]; // selectable durations for hourly services
  icon?: string; // icon key chosen in the Admin panel (see lib/service-icons)
  image?: string; // optional cover image URL added in the Admin panel
  /** Aggregate customer rating and number of submitted service reviews. */
  rating?: number;
  reviewCount?: number;
  /** Price a Premium Pro charges for this service; Regular Pros use `price`. */
  premiumPrice?: number;
  /** Set by /api/catalog when a Pro serving this service covers the customer's area. */
  availableInArea?: boolean;
}

/** Premium Pros are branded salons with their own rates; Regular Pros use the base price. */
export type ProviderTier = "premium" | "regular";
/** Who the customer wants to notify for a booking. */
export type TierPreference = ProviderTier | "both";

export interface ProviderReview {
  author: string;
  rating: number;
  text: string;
}

export interface Provider {
  id: string;
  name: string;
  /** Mobile the Pro signs in with in the Provider app (+91…). */
  phone?: string;
  services: string[]; // service slugs
  /** Chosen by Admin when the Pro is added; missing means Regular. */
  tier?: ProviderTier;
  lat: number;
  lng: number;
  city: string;
  /** H3 cell (resolution 8) of the provider's last known location. */
  h3Cell?: string;
  /** GeoJSON point for MongoDB 2dsphere queries (handbook geospatial model). */
  location?: { type: "Point"; coordinates: [number, number] };
  rating: number;
  jobs: number;
  experience: number;
  verified: boolean;
  policeVerified?: boolean;
  /** KYC document review state managed from the Admin panel. */
  kycStatus?: "Pending" | "Verified" | "Rejected";
  kycReviewedAt?: number;
  kycReviewedBy?: string;
  /** Provider profile photo uploaded by Admin (/api/uploads/<id> or https URL). */
  profilePhoto?: string;
  /** Provider's UPI ID used for amount-bearing payment QRs. */
  upiId?: string;
  /** Provider's UPI QR uploaded by Admin (/api/uploads/<id> or https URL). */
  upiQrCode?: string;
  /** Provider email shown on the ID card and public verification page. */
  email?: string;
  /** Emergency contact number printed on the Provider ID card. */
  emergencyContact?: string;
  /** One-time unique public QR token for the Provider ID card. Never regenerated. */
  qrCode?: string;
  /** When the unique QR token was issued. */
  qrIssuedAt?: number;
  /** KYC documents uploaded by Admin; viewable by Admin and by the Pro in their app. */
  docAadhaar?: string;
  docDrivingLicence?: string;
  docPoliceVerification?: string;
  docAddressProof?: string;
  hourlyRate?: number; // ₹/hr shown to the user after accept
  reviewCount?: number;
  reviews?: ProviderReview[];
  /** Server-owned single-job lock shared by web, mobile and admin surfaces. */
  activeBookingId?: string;
  availabilityStatus?: "available" | "busy" | "offline";
  availabilityUpdatedAt?: number;
  synthetic?: boolean; // dev-mode filler, never persisted
  /** Account lifecycle status; "suspended" = no completed service in the last 60 days. */
  status?: string;
  suspendedAt?: number;
  suspensionReason?: string;
  lastServiceAt?: number;
  createdAt?: number;
}

/** Snapshot of the accepted Pro shown to the user during tracking. */
export interface ProviderProfile {
  id: string;
  name: string;
  rating: number;
  jobs: number;
  experience: number;
  verified: boolean;
  policeVerified: boolean;
  hourlyRate: number;
  reviewCount: number;
  reviews: ProviderReview[];
  distanceKm: number;
  /** Frozen when the Pro accepts, so the customer sees who is coming. */
  profilePhoto?: string;
  /** Shown to the customer after acceptance as proof of police verification. */
  policeVerificationDoc?: string;
  /** Frozen UPI QR and UPI ID so the customer can pay the assigned Pro directly. */
  upiQrCode?: string;
  upiId?: string;
  /** Frozen ID card details shown to the customer when the Pro arrives. */
  phone?: string;
  email?: string;
  emergencyContact?: string;
  qrCode?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface GeoResult extends GeoPoint {
  label: string; // "Sector 56, Gurugram"
  city: string;
  state?: string;
  area?: string;
  pincode?: string;
  /** Distinguishes a user-selected Jaipur locality from a device GPS estimate. */
  source?: "manual" | "device";
}

export interface Address {
  id: string;
  label: string; // Home / Office / ...
  line1: string; // building / flat / colony
  line2?: string; // landmark
  city: string; // district / city
  pincode: string;
  lat?: number;
  lng?: number;
  isDefault?: boolean;
  state?: string;
  area?: string; // locality / post office area
}

export interface User {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  email?: string;
  photo?: string; // data URL
  referralCode: string;
  createdAt: number;
  /** account state managed from the Admin dashboard or by the cancellation policy */
  status?: "active" | "blocked" | "suspended" | "deleted";
  role?: "customer" | "provider" | "admin";
  updatedAt?: number;
  /** Signup channel recorded by the server: web or mobile_app. */
  registrationPlatform?: "web" | "mobile_app";
  /** Customer-initiated cancellations counted since the last reactivation. */
  cancellationCount?: number;
  /** Temporary suspension after more than three customer cancellations. */
  suspendedAt?: number | null;
  suspendedUntil?: number | null;
  suspensionReason?: string | null;
  /** Customer asked Admin to reactivate the suspended account. */
  unsuspendRequest?: { requestedAt: number; status: "pending" } | null;
  /** Customer notification switch; marketing alerts are skipped when false. */
  notificationsEnabled?: boolean;
  /** Preferred app theme, saved across logins. */
  themePreference?: "light" | "dark" | "system";
  /** Saved service IDs in the customer's wishlist. */
  wishlist?: string[];
  /** Customer who referred this account at signup. */
  referredBy?: string;
  /** Reward points (1 point = ₹1) earned on completed bookings and referrals. */
  rewardsPoints?: number;
  rewardsHistory?: Array<{ id: string; type: "earn" | "redeem" | "referral" | "expire" | "refund"; points: number; bookingId?: string; referredUserId?: string; at: number }>;
  rewardsAwardedBookings?: string[];
  /** Cancelled bookings whose reward points were already refunded. */
  rewardsRefundedBookings?: string[];
  /** Completed real bookings that already used one referral usage slot. */
  referralCountedBookings?: string[];
  /** Portion of rewardsPoints earned from referrals (usable in next 3 bookings). */
  referralPoints?: number;
  /** Bookings remaining in which referral points can be used. */
  referralBookingsLeft?: number;
  /** Kaamdaar Plus subscription: 10% off all bookings. */
  subscriptionPlan?: {
    plan: string;
    active: boolean;
    discountPercent: number;
    price: number;
    startedAt?: number;
    expiresAt?: number;
    cancelledAt?: number;
  };
}

export interface Coupon {
  id: string;
  code: string;
  name?: string;
  description?: string;
  /** percent = percentage of subtotal; fixed = flat rupee amount. */
  type: "percent" | "fixed";
  value: number;
  minOrder?: number;
  maxDiscount?: number;
  validFrom?: string | number;
  validTo?: string | number;
  usageLimit?: number;
  usedCount?: number;
  applicableServices?: string[] | string;
  applicableCategories?: string[] | string;
  active?: boolean;
}

export interface CouponAd {
  id: string;
  title: string;
  description?: string;
  image?: string;
  /** image | gif | carousel | video */
  adType?: string;
  images?: string[];
  video?: string;
  placement: string;
  couponCode?: string;
  startDate?: string | number;
  endDate?: string | number;
  active?: boolean;
  clicks?: number;
}

export interface ServiceArea {
  id: string;
  country?: string;
  state?: string;
  district?: string;
  city?: string;
  locality?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  active?: boolean;
  note?: string;
}

export type BookingMode = "instant" | "scheduled" | "recurring";

export type PaymentMethod = "cash" | "upi";

/**
 * Lifecycle of the dispatch flow:
 *   dispatched      → request pushed to every nearby Pro, waiting for an accept
 *   accepted        → a Pro accepted and the user confirmed them
 *   scheduled       → accepted for a future date/time (no live tracking yet)
 *   enroute         → Pro is on the way to the user's live location
 *   arrived         → Pro reached, waiting for the start OTP
 *   in_progress     → work started with the start OTP
 *   pending_confirm → Pro marked "Work Completed", waiting for the user's OTP
 *   completed       → user verified the completion OTP (payment follows)
 *   cancelled       → dropped at any point before work start
 */
export type BookingStatus =
  | "dispatched"
  | "accepted"
  | "scheduled"
  | "enroute"
  | "arrived"
  | "in_progress"
  | "pending_confirm"
  | "completed"
  | "cancelled";

export interface Booking {
  id: string;
  userId: string;
  phone: string;
  serviceId: string;
  serviceName: string;
  providerId: string;
  providerName: string;
  /** Immutable service coverage snapshot of the provider who accepted this booking. */
  providerServices?: string[];
  /** Which Pros the customer asked us to notify: premium only, regular only, or both. */
  tierPreference?: TierPreference;
  /** Tier of the Pro who accepted, frozen at accept time. */
  providerTier?: ProviderTier;
  address: Address;
  /** Frozen delivery mode of the booked service at creation time. */
  deliveryMode?: ServiceDeliveryMode;
  mode: BookingMode;
  date: string; // yyyy-mm-dd
  slot: string; // human readable time slot
  duration?: string;
  /** Optional customer note shown to the provider. */
  notes?: string;
  /** Extra top-level services booked together in one visit. */
  extraServiceIds?: string[];
  /** Book for someone else: contact person at the service address. */
  bookFor?: "self" | "other";
  contactName?: string;
  contactPhone?: string;
  /** Recurring booking repeat weekdays. */
  recurringDays?: string[];
  recurringUntil?: string;
  /** Set on auto-created recurring follow-ups; points to the first booking id. */
  recurringParentId?: string;
  /** Discounts applied at creation. */
  subscriptionDiscount?: number;
  rewardsUsed?: number;
  /** Part of rewardsUsed that came from the referral points bucket. */
  referralPointsUsed?: number;
  couponDiscount?: number;
  /** Optional tip added by the customer for the professional. */
  tipAmount?: number;
  amount: number;
  /** Immutable price/time snapshot of the parent service and selected add-ons. */
  selectedSubServiceIds?: string[];
  /** GST + coupon breakdown snapshot (server-calculated). */
  subtotal?: number;
  discount?: number;
  couponCode?: string;
  couponName?: string;
  taxableAmount?: number;
  cgst?: number;
  sgst?: number;
  totalGst?: number;
  grandTotal?: number;
  /** Sequential invoice number, e.g. Kaamdaar/2026-27/0000001. */
  invoiceNumber?: string;
  invoiceIssuedAt?: number;
  serviceItems?: Array<{ id: string; name: string; price: number; durationMinutes: number; serviceId?: string; description?: string; quantity?: number; unitPrice?: number; additional?: boolean }>;
  durationMinutes?: number;
  status: BookingStatus;
  createdAt: number;
  /** Absolute Jaipur-time start of a scheduled booking. */
  scheduledAt?: number;
  /** Provider search begins five hours before the selected slot. */
  scheduledAssignmentAt?: number;
  scheduledAssignmentStartedAt?: number;
  scheduledAssignmentStatus?: "waiting" | "searching" | "assigned" | "cancelled";
  rescheduledAt?: number;
  rescheduleCount?: number;

  /* ---- dispatch flow ---- */
  /** Nearby Pros currently notified; cleared for everyone else on first accept. */
  notifiedIds?: string[];
  /** All recipients in the active ring, including providers who already rejected. */
  dispatchRingIds?: string[];
  /** Active progressive search ring radius, from 1 through 5 km. */
  dispatchRadiusKm?: number;
  /** Current progressive search ring, from 1 through 5 km. */
  dispatchRingKm?: number;
  /** Cumulative number of providers notified across all rings. */
  dispatchNotifiedTotal?: number;
  dispatchedAt?: number;
  /** Hard expiry for the active one-kilometre ring offer window. */
  offerExpiresAt?: number;
  /** All service-matching provider IDs within 5 km, ordered by distance for ring filtering. */
  dispatchQueueIds?: string[];
  dispatchCursor?: number;
  dispatchStartedAt?: number;
  dispatchDeadlineAt?: number;
  /** Provider IDs whose 40-second offers expired without a response. */
  missedProviderIds?: string[];
  /** Provider IDs that explicitly rejected the offer. */
  rejectedProviderIds?: string[];
  /** Per-provider outcome timestamps used for accurate daily/weekly missed metrics. */
  providerOfferHistory?: Array<{ providerId: string; outcome: "missed" | "rejected"; at: number }>;
  /** Pro who accepted the job but did not arrive in time. */
  noShowProviderId?: string;
  /** When the no-show sweep put the job back into dispatch. */
  noShowAt?: number;
  /** The Pro reached the address but the customer was absent. */
  customerNoShow?: boolean;
  customerAbsentAt?: number;
  /** Set when no provider accepts within five minutes. */
  dispatchFailedAt?: number;
  dispatchFailedMessage?: string;
  acceptedAt?: number;
  /** when the user confirmed the Pro — the ETA animation runs from here */
  enrouteAt?: number;
  arrivedAt?: number;
  startedAt?: number;
  /** Individual work intervals; accepted additional work starts a fresh timer segment. */
  workSegments?: Array<{ startedAt: number; endedAt?: number }>;
  /** Provider quote awaiting customer OTP approval. */
  additionalWorkProposal?: {
    id: string;
    providerId: string;
    providerName: string;
    items: Array<{ serviceId: string; name: string; description?: string; quantity: number; unitPrice: number; durationMinutes: number }>;
    total: number;
    status: "pending" | "accepted" | "rejected" | "expired";
    requestedBy?: "provider" | "customer";
    createdAt: number;
    expiresAt: number;
    acceptedAt?: number;
    rejectedAt?: number;
  };
  /** Customer-only verification code; provider responses must redact it. */
  additionalWorkOtp?: string;
  completedAt?: number;
  paidAt?: number;
  paymentMethod?: PaymentMethod;
  /** Transient provider PATCH flag; the API consumes it and does not persist it. */
  paymentReported?: boolean;
  /** Transient customer flag: customer tapped Payment on the Payment Invoice. */
  paymentSubmitted?: boolean;
  /** Transient provider flag: provider confirmed Payment Received. */
  paymentConfirmed?: boolean;
  paymentStatus?: "unpaid" | "selected" | "reported" | "verified" | "disputed";
  paymentSelectedAt?: number;
  paymentReportedAt?: number;
  paymentReportedBy?: string;
  paymentReference?: string;
  paymentVerifiedAt?: number;
  paymentVerifiedBy?: string;
  cancelledAt?: number;
  cancelledBy?: "customer" | "provider" | "admin" | "system";
  cancellationReason?: string;
  /** Provider cancellation requests remain pending until an Admin reviews them. */
  cancellationRequest?: {
    requestedAt: number;
    requestedBy: string;
    providerName: string;
    reason: string;
    status: "pending" | "approved" | "rejected";
    reviewedAt?: number;
    reviewedBy?: string;
    reviewNote?: string;
  };
  /** 10% company commission deducted from the Pro's wallet on payment. */
  commission?: number;
  /** Estimated minutes to reach the user, shown while enroute. */
  etaMinutes?: number;
  /** Accepted Pro's snapshot (rating, verifications, hourly rate, reviews). */
  providerProfile?: ProviderProfile;
  /** 6-digit OTP the Pro must enter to start the work (user only sees it). */
  startOtp?: string;
  /** Server timestamp when the current start OTP expires (5 minutes after issue). */
  startOtpExpiresAt?: number;
  /** 6-digit OTP sent to the user after the Pro marks the work completed. */
  completeOtp?: string;
  /** Server timestamp when the current completion OTP expires (5 minutes after issue). */
  completeOtpExpiresAt?: number;
  /** Where the service happens — current location or a saved address. */
  originPoint?: GeoPoint;
  /** H3 cell (resolution 8) of the booking origin, for geospatial search. */
  originH3Cell?: string;
  /** Pro's position when it accepted — the map animation starts here. */
  providerPoint?: GeoPoint;
  /**
   * Live GPS position the Pro app reports while travelling to the job. The
   * customer's tracking screen and the admin panel both read this, so every
   * surface shows the same last-known point instead of animating a fake one.
   */
  livePoint?: GeoPoint;
  /** Customer live GPS shared while the booking is active. */
  customerLivePoint?: GeoPoint;
  customerPingAt?: number;
  customerPingCount?: number;
  /** Timestamp of the last provider live ping (ms). */
  pingAt?: number;
  /** How many position updates this job has received. */
  pingCount?: number;
  /** Set when the Pro taps "Start navigation" in the Provider app. */
  navigationStartedAt?: number;
  /** Append-only audit trail for this job, rendered in the Admin activity log. */
  events?: BookingEvent[];
}

/** Who caused a booking event — used for the coloured actor chip in the log. */
export type BookingActor = "customer" | "provider" | "admin" | "system";

/**
 * One line of the booking timeline. Written server-side on every transition so
 * the Admin log cannot be edited by a client, and so the customer screen can
 * show what actually happened instead of guessing from the current status.
 */
export interface BookingEvent {
  id: string;
  at: number;
  actor: BookingActor;
  /** machine key: created | accepted | declined | enroute | navigation | ping | arrived | started | pending_confirm | completed | cancelled | paid */
  type: string;
  title: string;
  detail?: string;
  status?: BookingStatus;
  lat?: number;
  lng?: number;
}

/** Buckets shown in My Bookings. */
export type BookingTab = "current" | "upcoming" | "previous";
