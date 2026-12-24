"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { browserLocation, reverseGeocode } from "../lib/geo";
import { isValidIndianPin } from "../lib/validation";
import {
  fetchIndianAreas,
  fetchIndianDistricts,
  fetchIndianStates,
  slugForName,
  type IndianArea,
  type IndianDistrict,
  type IndianState,
} from "../lib/indiaLocations";

export interface AddressValue {
  label: string;
  state: string;
  city: string;
  area: string;
  pincode: string;
  line1: string;
  line2: string;
  lat?: number;
  lng?: number;
}

const emptyValue: AddressValue = {
  label: "Home",
  state: "",
  city: "",
  area: "",
  pincode: "",
  line1: "",
  line2: "",
};

function matchName<T extends { name: string }>(list: T[], raw: string): T | undefined {
  const target = raw.trim().toUpperCase();
  if (!target) return undefined;
  return list.find((x) => x.name.trim().toUpperCase() === target);
}

export default function AddressFields({
  value,
  onChange,
  disabled,
}: {
  value: AddressValue;
  onChange: (v: AddressValue) => void;
  disabled?: boolean;
}) {
  const [detected, setDetected] = useState(false);
  const [states, setStates] = useState<IndianState[]>([]);
  const [districts, setDistricts] = useState<IndianDistrict[]>([]);
  const [areas, setAreas] = useState<IndianArea[]>([]);
  const [stateSlug, setStateSlug] = useState("");
  const [districtSlug, setDistrictSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetchIndianStates().then(setStates).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!value.state) return;
    const slug = stateSlug || slugForName(states, value.state);
    if (!slug) return;
    if (slug !== stateSlug) setStateSlug(slug);
    void fetchIndianDistricts(slug).then(setDistricts).catch(() => undefined);
  }, [value.state, states, stateSlug]);

  useEffect(() => {
    if (!stateSlug || !value.city) return;
    const dSlug = districtSlug || slugForName(districts, value.city);
    if (!dSlug) return;
    if (dSlug !== districtSlug) setDistrictSlug(dSlug);
    void fetchIndianAreas(stateSlug, dSlug).then(setAreas).catch(() => undefined);
  }, [value.city, districts, stateSlug, districtSlug]);

  async function detect() {
    setBusy(true);
    setError("");
    try {
      const point = await browserLocation();
      const geo = await reverseGeocode(point);
      const rawState = (geo.state ?? "").trim();
      const rawCity = (geo.city ?? "").trim();
      const rawArea = (geo.area || rawCity).trim();
      const rawPin = (geo.pincode ?? "").replace(/\D/g, "").slice(0, 6);

      const stList = states.length ? states : await fetchIndianStates();
      if (!states.length) setStates(stList);
      const st = matchName(stList, rawState);
      if (!st) {
        setDistricts([]);
        setAreas([]);
        setStateSlug("");
        setDistrictSlug("");
        setDetected(false);
        onChange({ ...value, lat: point.lat, lng: point.lng });
        setError("Could not match your state. Please select State, City and Area manually.");
        return;
      }

      const ds = await fetchIndianDistricts(st.slug);
      const d = matchName(ds, rawCity);
      let ar: IndianArea[] = [];
      let matchedArea: IndianArea | undefined;
      if (d) {
        const loaded = await fetchIndianAreas(st.slug, d.slug);
        matchedArea = matchName(loaded, rawArea);
        if (matchedArea) {
          ar = loaded;
        } else if (rawArea) {
          const synthetic: IndianArea = { name: rawArea, pincode: rawPin || value.pincode };
          matchedArea = synthetic;
          ar = [...loaded, synthetic];
        } else {
          ar = loaded;
        }
      }

      setStateSlug(st.slug);
      setDistricts(ds);
      setDistrictSlug(d?.slug ?? "");
      setAreas(ar);
      onChange({
        ...value,
        state: st.name,
        city: d?.name ?? "",
        area: matchedArea?.name ?? "",
        pincode: matchedArea?.pincode || rawPin || value.pincode,
        lat: matchedArea?.lat ?? point.lat,
        lng: matchedArea?.lng ?? point.lng,
      });
      setDetected(Boolean(d));
      if (!d) setError("District not found for this location. Select City and Area manually.");
    } catch {
      setDetected(false);
      setError("Could not detect your location. Please select State, City and Area manually.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStateChange(name: string) {
    const st = states.find((s) => s.name === name);
    setStateSlug(st?.slug ?? "");
    setDistricts([]);
    setAreas([]);
    setDistrictSlug("");
    onChange({ ...value, state: name, city: "", area: "", pincode: "", lat: undefined, lng: undefined });
    if (st?.slug) {
      const ds = await fetchIndianDistricts(st.slug);
      setDistricts(ds);
    }
  }

  async function handleCityChange(name: string) {
    const d = districts.find((x) => x.name === name);
    setDistrictSlug(d?.slug ?? "");
    setAreas([]);
    onChange({ ...value, city: name, area: "", pincode: "", lat: undefined, lng: undefined });
    if (stateSlug && d?.slug) {
      const ar = await fetchIndianAreas(stateSlug, d.slug);
      setAreas(ar);
    }
  }

  function handleAreaChange(name: string) {
    const a = areas.find((x) => x.name === name);
    onChange({
      ...value,
      area: name,
      pincode: a?.pincode ?? "",
      lat: a?.lat ?? value.lat,
      lng: a?.lng ?? value.lng,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setDetected(false)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-normal ${!detected ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
        >
          Enter manually
        </button>
        <button
          type="button"
          onClick={() => void detect()}
          disabled={disabled || busy}
          className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-normal ${detected ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
          Detect current location
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-xs text-slate-500">
        State, city, area and PIN code fill automatically. Enter only building and landmark details.
      </p>

      <select
        className="field"
        value={value.state}
        onChange={(e) => void handleStateChange(e.target.value)}
        disabled={disabled || detected}
      >
        <option value="">Select state</option>
        {states.map((s) => (
          <option key={s.slug} value={s.name}>
            {s.name}
          </option>
        ))}
      </select>

      <select
        className="field"
        value={value.city}
        onChange={(e) => void handleCityChange(e.target.value)}
        disabled={disabled || detected || !value.state}
      >
        <option value="">Select city / district</option>
        {districts.map((d) => (
          <option key={d.slug} value={d.name}>
            {d.name}
          </option>
        ))}
      </select>

      <div className="grid gap-3 sm:grid-cols-2">
        <select
          className="field"
          value={value.area}
          onChange={(e) => handleAreaChange(e.target.value)}
          disabled={disabled || detected || !value.city}
        >
          <option value="">Select area / locality</option>
          {areas.map((a) => (
            <option key={`${a.name}-${a.pincode}`} value={a.name}>
              {a.name}
            </option>
          ))}
        </select>
        <input
          className="field"
          placeholder="PIN code (auto)"
          value={value.pincode}
          readOnly
          disabled={disabled}
          aria-label="PIN code (auto-filled from area)"
        />
      </div>

      <input
        className="field"
        placeholder="Building / flat / colony"
        value={value.line1}
        onChange={(e) => onChange({ ...value, line1: e.target.value })}
        disabled={disabled}
      />
      <input
        className="field"
        placeholder="Landmark (optional)"
        value={value.line2}
        onChange={(e) => onChange({ ...value, line2: e.target.value })}
        disabled={disabled}
      />
      <select
        className="field"
        value={value.label}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
        disabled={disabled}
      >
        <option value="Home">Home</option>
        <option value="Office">Office</option>
        <option value="Other">Other</option>
      </select>
    </div>
  );
}

export function isTempAddressComplete(v: AddressValue): boolean {
  return v.line1.trim().length >= 3 && Boolean(v.state && v.city) && isValidIndianPin(v.pincode);
}

export { emptyValue };
export type { AddressValue as AddressFormValue };
