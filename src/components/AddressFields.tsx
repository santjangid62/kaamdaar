"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { browserLocation, reverseGeocode } from "../lib/geo";
import { isValidIndianPin } from "../lib/validation";
import {
  fetchIndianAreas,
  fetchIndianDistricts,
  fetchIndianStates,
  lookupIndianPincode,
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
      const nextState = (geo.state ?? "").toUpperCase();
      const nextCity = (geo.city ?? "").toUpperCase();
      const nextArea = geo.area || nextCity;
      const nextPin = geo.pincode ?? "";
      onChange({
        ...value,
        state: nextState || value.state,
        city: nextCity || value.city,
        area: nextArea || value.area,
        pincode: nextPin || value.pincode,
        lat: point.lat,
        lng: point.lng,
      });
      // try to resolve slugs from the already-loaded state list
      const st = states.length ? states : await fetchIndianStates();
      if (!states.length) setStates(st);
      const ss = slugForName(st, nextState);
      if (ss) {
        setStateSlug(ss);
        const ds = await fetchIndianDistricts(ss);
        setDistricts(ds);
        const dd = slugForName(ds, nextCity);
        if (dd) {
          setDistrictSlug(dd);
          const ar = await fetchIndianAreas(ss, dd);
          const merged = ar.some((a) => a.name.toLowerCase() === nextArea.toLowerCase())
            ? ar
            : [...ar, { name: nextArea, pincode: nextPin } as IndianArea];
          setAreas(merged);
        } else {
          setAreas([{ name: nextArea, pincode: nextPin } as IndianArea]);
        }
      }
      setDetected(true);
    } catch {
      setError("Could not detect your location. Please enter details manually.");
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
      pincode: a?.pincode ?? value.pincode,
      lat: a?.lat ?? value.lat,
      lng: a?.lng ?? value.lng,
    });
  }

  async function handlePincodeChange(pin: string) {
    const clean = pin.replace(/\D/g, "").slice(0, 6);
    onChange({ ...value, pincode: clean });
    if (clean.length === 6) {
      try {
        const res = await lookupIndianPincode(clean);
        const st = await fetchIndianStates();
        const ss = slugForName(st, res.state);
        onChange({
          ...value,
          pincode: clean,
          state: res.state || value.state,
          city: res.district || value.city,
          area: res.areas[0]?.name || value.area,
          lat: res.areas[0]?.lat ?? value.lat,
          lng: res.areas[0]?.lng ?? value.lng,
        });
        if (ss) {
          setStateSlug(ss);
          const ds = await fetchIndianDistricts(ss);
          setDistricts(ds);
          const dd = slugForName(ds, res.district);
          if (dd) {
            setDistrictSlug(dd);
            const ar = await fetchIndianAreas(ss, dd);
            setAreas(ar);
          }
        }
      } catch {
        // ignore
      }
    }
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
          placeholder="Pin code"
          value={value.pincode}
          onChange={(e) => void handlePincodeChange(e.target.value)}
          disabled={disabled || detected}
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