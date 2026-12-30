"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { identifyAccount, initAnalytics, resetAnalytics } from "../lib/analytics";
import { browserLocation, reverseGeocode } from "../lib/geo";
import { clearSession, loadSession, saveSession } from "../lib/store";
import { setCatalog } from "../lib/assistant";
import type { GeoResult, Provider, Service, User } from "../lib/types";

const LOC_KEY = "kaamdaar.location";
const RADIUS_KEY = "kaamdaar.radius-km";
const LOCATION_PROMPT_DISMISSED_KEY = "kaamdaar.location-prompt-dismissed";
// Staff workspaces show the location verification gate on every visit. Their
// paths do not use the customer "Not now" session flag.
const STAFF_PATH_PREFIXES = ["/admin", "/provider", "/kaamdaar", "/super-admin"];
export const isStaffPath = (pathname: string | null) =>
  !!pathname && STAFF_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));

interface AppContextValue {
  user: User | null;
  ready: boolean;
  /** Live catalogue from the backend (Admin panel is the source of truth). */
  services: Service[];
  categories: string[];
  categoryRecords: Array<{ id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number }>;
  subcategories: Array<{ id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number }>;
  providers: Provider[];
  settings: Record<string, string>;
  refreshCatalog: () => Promise<void>;
  /** true once the catalogue fetch finished (so pages can show a loader, not "not found"). */
  catalogReady: boolean;
  location: GeoResult | null;
  locating: boolean;
  locationError: string | null;
  locationPromptVisible: boolean;
  dismissLocationPrompt: () => void;
  radiusKm: 3 | 5;
  setRadiusKm: (radius: 3 | 5) => void;
  detectLocation: () => Promise<void>;
  setLocation: (next: GeoResult, source?: "manual" | "device") => void;
  signIn: (user: User) => void;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState<string | null>(null);
  useEffect(() => {
    // Read the route after mount; the update must not run inside the effect body.
    const timer = window.setTimeout(() => setPathname(window.location.pathname), 0);
    return () => window.clearTimeout(timer);
  }, []);
  // Until the browser route is known, do not run customer-only location logic.
  const isStaffRoute = pathname === null || pathname.startsWith("/admin") || pathname.startsWith("/provider") || pathname.startsWith("/kaamdaar") || pathname.startsWith("/super-admin");
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryRecords, setCategoryRecords] = useState<Array<{ id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number }>>([]);
  const [subcategories, setSubcategories] = useState<Array<{ id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number }>>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [catalogReady, setCatalogReady] = useState(false);
  const [location, setLoc] = useState<GeoResult | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  // Closed by default: only a first visit without a saved point opens the gate.
  const [locationPromptVisible, setLocationPromptVisible] = useState(false);

  // Staff workspaces no longer block on the device location gate: it was
  // covering the dashboard right after login and made sign-in look broken.
  // Location is still verified lazily where a feature needs it.
  // (Kept as a no-op so the effect identity stays stable.)
  useEffect(() => {
    // Intentionally disabled.
  }, [pathname]);
  const [radiusKm, setRadiusKmState] = useState<3 | 5>(5);
  /** Latest known point, read by refreshCatalog without re-creating it. */
  const locationRef = useRef<GeoResult | null>(null);
  const manualLocationSelectedRef = useRef(false);
  const locationRequestIdRef = useRef(0);

  const setLocation = useCallback((next: GeoResult, source: "manual" | "device" = "manual") => {
    const saved: GeoResult = { ...next, source };
    if (source === "manual") {
      manualLocationSelectedRef.current = true;
      locationRequestIdRef.current += 1; // invalidate any pending GPS lookup
    }
    locationRef.current = saved;
    setLoc(saved);
    setLocationError(null);
    setLocationPromptVisible(false);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LOC_KEY, JSON.stringify(saved));
      } catch {
        /* ignore */
      }
    }
  }, []);

  const dismissLocationPrompt = useCallback(() => {
    setLocationPromptVisible(false);
    try {
      window.sessionStorage.setItem(LOCATION_PROMPT_DISMISSED_KEY, "1");
    } catch {
      /* ignore private-mode storage restrictions */
    }
  }, []);

  const setRadiusKm = useCallback((next: 3 | 5) => {
    setRadiusKmState(next);
    try {
      window.localStorage.setItem(RADIUS_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  const detectLocation = useCallback(async () => {
    manualLocationSelectedRef.current = false;
    const requestId = ++locationRequestIdRef.current;

    setLocating(true);
    setLocationError(null);
    setLocationPromptVisible(true);
    // Do not leave a previous/stale address visible while a fresh GPS fix is
    // being acquired. If the new fix fails, the UI must show the error rather
    // than presenting an old location as if it were current.
    locationRef.current = null;
    setLoc(null);
    try {
      window.localStorage.removeItem(LOC_KEY);
    } catch {
      /* ignore storage restrictions */
    }
    try {
      const point = await browserLocation();
      const geo = await reverseGeocode(point);
      // If the user chose a locality while GPS/reverse-geocoding was pending,
      // discard this older device result instead of moving the service radius.
      if (requestId === locationRequestIdRef.current && !manualLocationSelectedRef.current) {
        setLocation(geo, "device");
      }
    } catch (error) {
      if (requestId === locationRequestIdRef.current && !manualLocationSelectedRef.current) {
        const code = error instanceof Error ? error.message : "unavailable";
        const message = code === "low-accuracy"
          ? "Your device location is too approximate (over 1 km). Turn on precise Location Services/GPS and retry; desktop Wi-Fi estimates may be less accurate than phone GPS."
          : code === "inconsistent-location"
            ? "GPS readings do not agree. Your device may be estimating location from Wi-Fi/IP instead of GPS. Use a phone with precise Location enabled and retry."
          : code === "permission-denied"
          ? "Browser location permission is blocked. Allow Location access for this site in your browser settings, then retry."
          : code === "position-unavailable"
            ? "Your device could not determine the location. Turn on device Location/GPS and check your internet connection, then retry."
            : code === "timeout"
              ? "Location detection timed out. Move to an open area or check GPS, then retry."
              : "Unable to detect your location. Check browser permission and device GPS, then retry.";
        setLocationError(message);
        let wasDismissed = false;
        try {
          wasDismissed = window.sessionStorage.getItem(LOCATION_PROMPT_DISMISSED_KEY) === "1";
        } catch {
          /* ignore */
        }
        if (!wasDismissed) setLocationPromptVisible(true);
      }
    } finally {
      if (requestId === locationRequestIdRef.current) setLocating(false);
    }
  }, [setLocation]);

  const signIn = useCallback((next: User) => {
    setUser(next);
    saveSession(next);
    // analytics identity is the opaque account hash, never the phone number
    void identifyAccount(next.id);
    // best-effort web push registration (no-op when VAPID key is unset)
    void (async () => {
      const { registerWebPush } = await import("../lib/web-push");
      await registerWebPush("/api/users/device-token");
    })();
  }, []);

  const refreshUser = useCallback(async () => {
    const session = loadSession();
    if (!session) return;
    // re-read the account from the backend so profile edits and admin
    // block/delete actions apply without re-login
    try {
      const res = await fetch(`/api/users/resolve?phone=${encodeURIComponent(session.phone)}`);
      // A missing lookup row can be caused by a transient DB/environment
      // mismatch. Do not log a returning customer out on refresh; only an
      // explicit blocked/deleted response or an expired/revoked session
      // (401/403) revokes the cached session.
      if (res.status === 401 || res.status === 403) {
        clearSession();
        resetAnalytics();
        setUser(null);
        return;
      }
      if (res.status === 404) {
        setUser(session);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { user: User | null };
        if (data.user && data.user.status !== "blocked") {
          setUser(data.user);
          saveSession(data.user);
          return;
        }
        if (data.user?.status === "blocked") {
          clearSession();
          setUser(null);
          return;
        }
      }
    } catch {
      /* backend unreachable — keep the cached session */
    }
    setUser(session);
  }, []);

  const logout = useCallback(() => {
    void (async () => {
      try {
        await fetch("/api/auth/session", { method: "DELETE", credentials: "same-origin" });
      } catch {
        /* best-effort revoke; still clear local state */
      }
      clearSession();
      resetAnalytics();
      setUser(null);
      if (typeof window !== "undefined") {
        // Full reload drops any stale client state that would otherwise keep
        // the OTP/login flow stuck after signing out.
        window.location.assign("/");
      }
    })();
  }, []);

  const refreshCatalog = useCallback(async () => {
    // Area-aware: services a nearby Pro actually covers come back first, and
    // the rest of the catalogue still follows in the same list.
    const point = locationRef.current;
    const query = point ? `?lat=${point.lat}&lng=${point.lng}` : "";
    try {
      const res = await fetch(`/api/catalog${query}`);
      const data = (await res.json()) as {
        services?: Service[];
        categories?: string[];
        categoryRecords?: Array<{ id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number }>;
        subcategories?: Array<{ id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number }>;
        settings?: Record<string, string>;
      };
      const list = data.services ?? [];
      setSettings(data.settings ?? {});
      // An intentionally emptied catalogue (Admin bulk delete) is a valid
      // successful response too; never keep stale services in client state.
      setServices(list);
      setCategories(data.categories ?? []);
      setCategoryRecords(data.categoryRecords ?? []);
      setSubcategories(data.subcategories ?? []);
      setCatalog(list);
    } catch {
      /* keep the last successful catalog */
    }
    setCatalogReady(true);
  }, []);

  // Re-rank the catalogue the moment the customer's location is known or
  // changes, so "available in your area" services move to the top.
  useEffect(() => {
    if (!location) return;
    locationRef.current = location;
    void refreshCatalog();
  }, [location, refreshCatalog]);

  // Share the customer's live GPS only while an active booking is in progress.
  // GPS permission is already requested by the customer location gate; staff routes are excluded.
  useEffect(() => {
    if (!user || isStaffRoute || !navigator.geolocation) return;
    let active = true;
    let latestPoint: { lat: number; lng: number; accuracy?: number } | null = null;
    let watchId: number | null = null;
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        latestPoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
      },
      () => { /* retain last known point; do not block the customer UI */ },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    const sync = async () => {
      if (!latestPoint || !active) return;
      try {
        const response = await fetch(`/api/bookings?userId=${encodeURIComponent(user.id)}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { bookings?: Array<{ id: string; status: string }> };
        const activeBookings = (data.bookings ?? []).filter((booking) =>
          ["dispatched", "accepted", "scheduled", "enroute", "arrived", "in_progress"].includes(booking.status),
        );
        await Promise.all(activeBookings.map((booking) =>
          fetch(`/api/bookings/${encodeURIComponent(booking.id)}/customer-location`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(latestPoint),
          }).catch(() => undefined),
        ));
      } catch {
        /* transient auth/network errors retry on the next sync */
      }
    };
    const timer = window.setInterval(() => void sync(), 15000);
    void sync();
    return () => {
      active = false;
      window.clearInterval(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [user, isStaffRoute]);

  // Load the live catalogue + provider roster once the shell hydrates, so
  // every page renders what the Admin panel actually manages.
  useEffect(() => {
    const refreshProviders = async () => {
      try {
        const res = await fetch("/api/providers");
        if (!res.ok) return;
        const data = (await res.json()) as { providers?: Provider[] };
        if (Array.isArray(data.providers)) setProviders(data.providers);
      } catch {
        /* keep the last successful provider list */
      }
    };
    // The catalogue is fetched once the cached location is known (or right
    // after hydration when no location is saved). Avoid a duplicate fetch.
    queueMicrotask(() => {
      void refreshProviders();
    });
    const refreshOnFocus = () => {
      void refreshCatalog();
      void refreshProviders();
    };
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [refreshCatalog]);

  useEffect(() => {
    const theme = [
      ["--color-navy", settings.brand_navy],
      ["--color-blue-600", settings.brand_blue],
      ["--color-flame", settings.brand_orange],
      ["--color-flame-600", settings.brand_orange],
      ["--color-offwhite", settings.brand_background],
    ] as const;
    for (const [token, value] of theme) {
      if (value && /^#[\da-f]{6}$/i.test(value)) {
        document.documentElement.style.setProperty(token, value);
      }
    }
  }, [settings]);

  // Hydrate from localStorage after mount — reading it during render would
  // produce a server/client HTML mismatch on hydration.
  useEffect(() => {
    initAnalytics();

    const session = loadSession();
    if (session) {
      // Show the cached account at once. refreshUser validates the session and
      // reloads the fresh profile in a single request (401/403 clears it).
      setUser(session);
      void identifyAccount(session.id);
      void refreshUser();
    }

    let hasSavedLocation = false;
    let promptDismissedThisSession = false;
    try {
      promptDismissedThisSession = window.sessionStorage.getItem(LOCATION_PROMPT_DISMISSED_KEY) === "1";
    } catch {
      /* ignore */
    }
    try {
      const cached = window.localStorage.getItem(LOC_KEY);
      if (cached) {
        const saved = JSON.parse(cached) as GeoResult;
        // A point the customer picked by hand is always usable. A device fix is
        // only reused when it was precise enough to place the Pro radius.
        if (saved.source === "manual" || Number(saved.accuracy ?? 9999) <= 100) {
          locationRef.current = saved;
          hasSavedLocation = true;
          // Show the cached location on the next tick, outside the effect body.
          window.setTimeout(() => setLoc(saved), 0);
        }
      }
      const cachedRadius = window.localStorage.getItem(RADIUS_KEY);
      if (cachedRadius === "3" || cachedRadius === "5") {
        const radius = Number(cachedRadius) as 3 | 5;
        window.setTimeout(() => setRadiusKmState(radius), 0);
      }
    } catch {
      /* ignore */
    }
    // Fetch the catalogue once now if no saved location will trigger the
    // location effect below (that effect refreshes it with area ranking).
    if (!hasSavedLocation) void refreshCatalog();

    // Mark the app ready on the next tick, outside the effect body.
    window.setTimeout(() => setReady(true), 0);

    // Do not block the page when a usable point is saved, or when the visitor
    // already chose "Not now" in this tab session. Only a fresh visitor sees
    // the gate.
    if (hasSavedLocation || promptDismissedThisSession) return;

    // Permissions are granted through PermissionGate first. Until the visitor
    // has answered it, skip auto-detection so the browser prompts come from
    // that gate in the right order.
    let permissionsAsked = false;
    try {
      permissionsAsked = window.localStorage.getItem("kaamdaar.permissions-asked") === "1";
    } catch {
      /* ignore storage restrictions */
    }
    if (!permissionsAsked) return;

    // First visit: ask the browser for a device fix. Staff workspaces skip the
    // gate so admins/providers are not blocked after signing in.
    if (isStaffRoute) return;
    window.setTimeout(() => setLocationPromptVisible(true), 0);
    manualLocationSelectedRef.current = false;
    if (isStaffRoute) return;
    // If the user denies it, or the device cannot locate precisely, the prompt
    // shows the reason and offers a retry; the customer can also pick an area
    // by hand or dismiss the prompt instead of being stuck.
    void detectLocation();
  }, [detectLocation, refreshUser, refreshCatalog]);

  const value = useMemo<AppContextValue>(
    () => ({
      user,
      ready,
      services,
      categories,
      categoryRecords,
      subcategories,
      providers,
      settings,
      refreshCatalog,
      catalogReady,
      location,
      locating,
      locationError,
      locationPromptVisible,
      dismissLocationPrompt,
      radiusKm,
      setRadiusKm,
      detectLocation,
      setLocation,
      signIn,
      refreshUser,
      logout,
    }),
    [user, ready, services, categories, providers, settings, refreshCatalog, catalogReady, location, locating, locationError, locationPromptVisible, dismissLocationPrompt, radiusKm, setRadiusKm, detectLocation, setLocation, signIn, refreshUser, logout],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
