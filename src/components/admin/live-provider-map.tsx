"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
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

export default function LiveProviderMap({ providers, selectedId, onSelect }: {
  providers: LiveProvider[]; selectedId?: string; onSelect: (id: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const latest = useRef({ providers, selectedId, onSelect });
  useEffect(() => { latest.current = { providers, selectedId, onSelect }; }, [providers, selectedId, onSelect]);

  useEffect(() => {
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
        const { providers: rows, selectedId: selected, onSelect: select } = latest.current;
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
            '<br/><span style="color:' + color + ';font-weight:700">' + LABELS[p.status] +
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
      };
      render();
      (instance as LeafletMap & { __kaamdaarRender?: () => void }).__kaamdaarRender = render;
    });
    return () => {
      disposed = true;
      markers.current.clear();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current as (LeafletMap & { __kaamdaarRender?: () => void }) | null;
    instance?.__kaamdaarRender?.();
  }, [providers, selectedId]);

  return <div ref={el} className="h-[440px] w-full rounded-2xl" aria-label="Live Jaipur provider map" />;
}
