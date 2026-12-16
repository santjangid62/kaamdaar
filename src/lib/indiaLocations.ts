export interface IndianState {
  name: string;
  slug: string;
}

export interface IndianDistrict {
  name: string;
  slug: string;
}

export interface IndianArea {
  name: string;
  pincode: string;
  lat?: number;
  lng?: number;
}

const BASE = "https://aniket-thapa.github.io/india-pincode-api";

let statesCache: IndianState[] | null = null;

export async function fetchIndianStates(): Promise<IndianState[]> {
  if (statesCache) return statesCache;
  const res = await fetch(`${BASE}/states.json`, { cache: "force-cache" });
  if (!res.ok) throw new Error("Could not load states");
  const data = (await res.json()) as Array<{ name: string; slug: string }>;
  statesCache = data.map((s) => ({ name: s.name, slug: s.slug }));
  return statesCache;
}

export async function fetchIndianDistricts(stateSlug: string): Promise<IndianDistrict[]> {
  const res = await fetch(`${BASE}/states/${stateSlug}.json`, { cache: "force-cache" });
  if (!res.ok) throw new Error("Could not load districts");
  const data = (await res.json()) as { districts: Array<{ name: string; slug: string }> };
  return (data.districts ?? []).map((d) => ({ name: d.name, slug: d.slug }));
}

export async function fetchIndianAreas(stateSlug: string, districtSlug: string): Promise<IndianArea[]> {
  const res = await fetch(`${BASE}/districts/${stateSlug}/${districtSlug}.json`, { cache: "force-cache" });
  if (!res.ok) throw new Error("Could not load areas");
  const data = (await res.json()) as { offices: Array<{ officeName: string; pincode: string; latitude?: number; longitude?: number }> };
  const seen = new Set<string>();
  const out: IndianArea[] = [];
  for (const o of data.offices ?? []) {
    const key = `${o.officeName}|${o.pincode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: o.officeName, pincode: o.pincode, lat: o.latitude, lng: o.longitude });
  }
  return out;
}

export async function lookupIndianPincode(pincode: string): Promise<{
  state: string;
  district: string;
  areas: IndianArea[];
}> {
  const res = await fetch(`${BASE}/pincodes/${pincode}.json`, { cache: "force-cache" });
  if (!res.ok) throw new Error("Pin code not found");
  const data = (await res.json()) as {
    state: string;
    district: string;
    offices: Array<{ officeName: string; latitude?: number; longitude?: number }>;
  };
  const seen = new Set<string>();
  const areas: IndianArea[] = [];
  for (const o of data.offices ?? []) {
    const key = `${o.officeName}|${pincode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    areas.push({ name: o.officeName, pincode, lat: o.latitude, lng: o.longitude });
  }
  return { state: (data.state ?? "").toUpperCase(), district: (data.district ?? "").toUpperCase(), areas };
}

export function slugForName(list: Array<{ name: string; slug: string }>, name: string): string | undefined {
  const found = list.find((x) => x.name.toUpperCase() === name.toUpperCase());
  return found?.slug;
}