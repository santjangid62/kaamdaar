"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, MapPin, Star, Trash2 } from "lucide-react";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";
import { isValidIndianPin } from "../lib/validation";
import { deleteAddress, listAddresses, saveAddress } from "../lib/store";
import type { Address } from "../lib/types";
import AddressFields, { emptyValue, type AddressFormValue } from "./AddressFields";

export default function AddressBook() {
  const { user } = useApp();
  const { s } = useLang();
  const [list, setList] = useState<Address[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<AddressFormValue>({ ...emptyValue });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (user) void listAddresses(user.id).then(setList);
  }, [user]);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (form.line1.trim().length < 3) next.line1 = "Building / flat / colony is required";
    if (!form.state) next.state = "State is required";
    if (!form.city) next.city = "City is required";
    if (!isValidIndianPin(form.pincode)) next.pincode = "Valid 6-digit pin code is required";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function add() {
    if (!user || !validate() || list.length >= 5) return;
    setBusy(true);
    try {
      const next = await saveAddress(user.id, {
        id: "",
        label: form.label.trim() || "Home",
        line1: form.line1.trim(),
        line2: form.line2.trim(),
        city: form.city.trim(),
        pincode: form.pincode,
        lat: form.lat,
        lng: form.lng,
        isDefault: list.length === 0,
        state: form.state,
        area: form.area,
      });
      setList(next);
      setForm({ ...emptyValue });
      setErrors({});
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!user) return;
    setList(await deleteAddress(user.id, id));
  }

  async function makeDefault(addr: Address) {
    if (!user) return;
    setList(await saveAddress(user.id, { ...addr, isDefault: true }));
  }

  if (!user) return null;

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="font-normal text-slate-900">{s.address.title}</h2>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={list.length >= 5}
          className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold shadow-lg transition-all duration-200 ${list.length >= 5 ? "cursor-not-allowed bg-slate-200 text-slate-500" : "bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-blue-500/30 hover:scale-105 hover:shadow-xl hover:shadow-blue-500/40"}`}
        >
          {list.length >= 5 ? "5/5 addresses saved" : s.address.add}
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {list.length === 0 && !open && (
          <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">
            {s.address.empty}
          </p>
        )}

        {list.map((a) => (
          <div key={a.id} className="flex items-start gap-3 rounded-xl border border-slate-200 p-4">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-normal text-slate-900">
                {a.label}
                {a.isDefault && (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-normal uppercase text-blue-700">
                    {s.address.default}
                  </span>
                )}
              </p>
              <p className="truncate text-sm text-slate-500">
                {[a.area, a.line1].filter(Boolean).join(", ")}
                {a.line2 ? `, ${a.line2}` : ""}
                {a.city ? `, ${a.city}` : ""}
                {a.state ? `, ${a.state}` : ""}
                {a.pincode ? ` – ${a.pincode}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {!a.isDefault && (
                <button
                  type="button"
                  onClick={() => void makeDefault(a)}
                  title={s.address.makeDefault}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
                >
                  <Star className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void remove(a.id)}
                title={s.address.del}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {open && (
        <div className="mt-4 rounded-xl bg-slate-50 p-4">
          <AddressFields value={form} onChange={setForm} disabled={busy} />
          {Object.values(errors).length > 0 && (
            <div className="mt-2 space-y-1">
              {Object.values(errors).map((e, i) => (
                <p key={i} className="text-xs text-red-600">{e}</p>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy}
              className="btn-primary py-2 text-xs"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {s.booking.saveAddr}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="py-2 text-xs text-slate-500">
              {s.booking.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}