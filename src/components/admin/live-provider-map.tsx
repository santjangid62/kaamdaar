"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker, Polyline } from "leaflet";
import "leaflet/dist/leaflet.css";

export type LiveProvider = {
  id: string; name: string; phone: string; lat: number; lng: number;
  status: "available" | "busy" | "offline" | "stale";
  lastSeenAt: number | null; accuracy: number | null; activeBookingId: string;
};

const JAIPUR = { lat: 26.9124, lng: 75.7873 };
const COLORS: Record<LiveProvider["status"], string> = {
  available: "#16a34a", busy: "#f59e0b", offline: "#64748b", stale: "#dc2626",
};
const LABELS: Record<LiveProvider["status"], string> = {
  available: "Available", busy: "Busy", offline: "Offline", stale: "GPS stale",
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export type LiveCustomer = {
  id: string; name: string; phone: string; lat: number | null; lng: number | null; address: string;
  status: "online" | "stale" | "offline";
  lastSeenAt: number | null; accuracy: number | null; activeBookingId: string;
};
const CUSTOMER_COLORS: Record<LiveCustomer["status"], string> = {
  online: "#0284c7", stale: "#dc2626", offline: "#64748b",
};
const CUSTOMER_LABELS: Record<LiveCustomer["status"], string> = {
  online: "Online", stale: "GPS stale", offline: "Offline",
};

export type LiveBookingLocation = { id: string; serviceName: string; customer: { lat: number; lng: number } | null; provider: { lat: number; lng: number } | null };

export default function LiveProviderMap({ providers, customers, bookings, selectedId, onSelect }: {
  providers: LiveProvider[]; customers: LiveCustomer[]; bookings: LiveBookingLocation[]; selectedId?: string; onSelect: (id: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const customerMarkers = useRef(new Map<string, Marker>());
  const bookingMarkers = useRef(new Map<string, Marker[]>());
  const bookingLines = useRef(new Map<string, Polyline>());
  const latest = useRef({ providers, customers, bookings, selectedId, onSelect });
  useEffect(() => { latest.current = { providers, customers, bookings, selectedId, onSelect }; }, [providers, customers, bookings, selectedId, onSelect]);

  useEffect(() => {
    // Capture the maps now: the cleanup must not read a ref after unmount.
    const markerMap = markers.current;
    const customerMarkerMap = customerMarkers.current;
    const bookingMarkerMap = bookingMarkers.current;
    const bookingLineMap = bookingLines.current;
    let disposed = false;
    void import("leaflet").then((mod) => {
      if (disposed || !el.current || map.current) return;
      const L = mod.default;
      const instance = L.map(el.current, { scrollWheelZoom: true }).setView([JAIPUR.lat, JAIPUR.lng], 12);
      map.current = instance;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(instance);

      const render = () => {
        const { providers: rows, bookings: jobs, selectedId: selected, onSelect: select } = latest.current;
        const seen = new Set<string>();
        for (const p of rows) {
          seen.add(p.id);
          const color = COLORS[p.status];
          const size = selected === p.id ? 38 : 30;
          const icon = L.divIcon({
            className: "kaamdaar-live-provider-pin",
            html: '<span style="display:block;width:' + size + 'px;height:' + size + 'px;border-radius:50% 50% 50% 8px;transform:rotate(-45deg);background:' + color + ';border:3px solid white;box-shadow:0 2px 8px #0005"></span>',
            iconSize: [size, size], iconAnchor: [size / 2, size / 2],
          });
          const tooltip = '<div style="min-width:160px"><strong>' + escapeHtml(p.name) +
            '</strong><br/>' + escapeHtml(p.phone || "Phone unavailable") +
            '<br/><span style="color:' + color + ';font-weight:400">' + LABELS[p.status] +
            '</span></div>';
          const marker = markers.current.get(p.id);
          if (marker) {
            marker.setLatLng([p.lat, p.lng]);
            marker.setIcon(icon);
            marker.setTooltipContent(tooltip);
          } else {
            const created = L.marker([p.lat, p.lng], { icon })
              .bindTooltip(tooltip, { direction: "top", offset: [0, -12], opacity: 0.98 })
              .on("click", () => select(p.id))
              .addTo(instance);
            markers.current.set(p.id, created);
          }
        }
        for (const [id, marker] of markers.current) {
          if (!seen.has(id)) { marker.remove(); markers.current.delete(id); }
        }

        // Online customers: round pins with a white C, colored by status.
        const { customers: customerRows } = latest.current;
        const seenCustomers = new Set<string>();
        for (const c of customerRows) {
          if (typeof c.lat !== "number" || typeof c.lng !== "number") continue;
          seenCustomers.add(c.id);
          const color = CUSTOMER_COLORS[c.status];
          const icon = L.divIcon({
            className: "kaamdaar-live-customer-pin",
            html: '<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:' + color + ';color:white;border:3px solid white;font-size:12px;box-shadow:0 2px 8px #0005">C</span>',
            iconSize: [26, 26], iconAnchor: [13, 13],
          });
          const tooltip = '<div style="min-width:160px"><strong>' + escapeHtml(c.name) +
            '</strong><br/>' + escapeHtml(c.phone || "Phone unavailable") +
            (c.address ? '<br/>' + escapeHtml(c.address) : '') +
            '<br/><span style="color:' + color + ';font-weight:400">' + CUSTOMER_LABELS[c.status] +
            '</span></div>';
          const marker = customerMarkers.current.get(c.id);
          if (marker) {
            marker.setLatLng([c.lat, c.lng]);
            marker.setIcon(icon);
            marker.setTooltipContent(tooltip);
          } else {
            const created = L.marker([c.lat, c.lng], { icon })
              .bindTooltip(tooltip, { direction: "top", offset: [0, -10], opacity: 0.98 })
              .addTo(instance);
            customerMarkers.current.set(c.id, created);
          }
        }
        for (const [id, marker] of customerMarkers.current) {
          if (!seenCustomers.has(id)) { marker.remove(); customerMarkers.current.delete(id); }
        }

        // Customer/provider GPS pins and a dashed straight-line separation, not a road route.
        const seenJobs = new Set<string>();
        for (const job of jobs) {
          if (!job.customer && !job.provider) continue;
          seenJobs.add(job.id);
          (bookingMarkers.current.get(job.id) ?? []).forEach((item) => item.remove());
          const jobMarkers: Marker[] = [];
          const points: [number, number][] = [];
          if (job.customer) {
            const point: [number, number] = [job.customer.lat, job.customer.lng];
            points.push(point);
            jobMarkers.push(L.marker(point, { icon: L.divIcon({ className: "kaamdaar-job-pin", html: '<span style="display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#2563eb;color:white;border:2px solid white;font-weight:400">C</span>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).bindTooltip("Customer · " + job.serviceName).addTo(instance));
          }
          if (job.provider) {
            const point: [number, number] = [job.provider.lat, job.provider.lng];
            points.push(point);
            jobMarkers.push(L.marker(point, { icon: L.divIcon({ className: "kaamdaar-job-pin", html: '<span style="display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#f26a21;color:white;border:2px solid white;font-weight:400">P</span>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).bindTooltip("Provider · " + job.serviceName).addTo(instance));
          }
          bookingMarkers.current.set(job.id, jobMarkers);
          const previous = bookingLines.current.get(job.id);
          if (previous) previous.remove();
          if (points.length === 2) bookingLines.current.set(job.id, L.polyline(points, { color: "#7c3aed", weight: 3, opacity: 0.75, dashArray: "7 7" }).addTo(instance));
        }
        for (const [id, items] of bookingMarkers.current) {
          if (!seenJobs.has(id)) {
            items.forEach((item) => item.remove());
            bookingMarkers.current.delete(id);
            const line = bookingLines.current.get(id);
            if (line) line.remove();
            bookingLines.current.delete(id);
          }
        }
      };
      render();
      (instance as LeafletMap & { __kaamdaarRender?: () => void }).__kaamdaarRender = render;
    });
    return () => {
      disposed = true;
      markerMap.clear();
      customerMarkerMap.clear();
      bookingMarkerMap.clear();
      bookingLineMap.clear();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current as (LeafletMap & { __kaamdaarRender?: () => void }) | null;
    instance?.__kaamdaarRender?.();
  }, [providers, customers, bookings, selectedId]);

  return <div ref={el} className="h-[440px] w-full rounded-2xl" aria-label="Live Jaipur providers and customers map" />;
}
