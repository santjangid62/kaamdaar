import { NextResponse } from "next/server";
import { get, ready, upsert } from "../../../../../server/db";
import { isAuthed } from "../../../../../lib/admin/auth";

export type GstSettings = {
  legalName: string;
  tradeName: string;
  gstin: string;
  registrationType: "regular" | "composition" | "unregistered";
  gstEnabled: boolean;
  gstRate: number;
  sacCode: string;
  serviceDescription: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  invoicePrefix: string;
  invoiceNumberFormat: string;
  financialYearStartMonth: number;
  invoiceTerms: string;
  invoiceFooter: string;
};

const defaults: GstSettings = {
  legalName: "", tradeName: "Kaamdaar", gstin: "",
  registrationType: "unregistered", gstEnabled: true, gstRate: 5,
  sacCode: "", serviceDescription: "Home services",
  addressLine1: "", addressLine2: "", city: "", state: "Rajasthan",
  stateCode: "08", pincode: "", invoicePrefix: "KDM",
  invoiceNumberFormat: "{PREFIX}/{YYYYMM}/{SEQUENCE}",
  financialYearStartMonth: 4, invoiceTerms: "", invoiceFooter: "Thank you for choosing Kaamdaar.",
};

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  await ready();
  const saved = await get<Partial<GstSettings>>("settings", "gst_settings");
  return NextResponse.json({ settings: { ...defaults, ...(saved ?? {}) } }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  await ready();
  let input: Partial<GstSettings>;
  try { input = await req.json() as Partial<GstSettings>; }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const current = { ...defaults, ...((await get<Partial<GstSettings>>("settings", "gst_settings")) ?? {}) };
  const next = { ...current, ...input };
  next.gstin = String(next.gstin ?? "").replace(/\s+/g, "").toUpperCase();
  next.stateCode = String(next.stateCode ?? "").trim();
  next.pincode = String(next.pincode ?? "").replace(/\D/g, "");
  next.invoicePrefix = String(next.invoicePrefix ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12);
  next.gstRate = Number(next.gstRate);
  next.financialYearStartMonth = Number(next.financialYearStartMonth);

  if (!Number.isFinite(next.gstRate) || next.gstRate < 0 || next.gstRate > 100) {
    return NextResponse.json({ error: "GST rate must be between 0 and 100" }, { status: 400 });
  }
  if (!Number.isInteger(next.financialYearStartMonth) || next.financialYearStartMonth < 1 || next.financialYearStartMonth > 12) {
    return NextResponse.json({ error: "Financial year start month must be 1–12" }, { status: 400 });
  }
  if (next.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(next.gstin)) {
    return NextResponse.json({ error: "GSTIN format is invalid. Please verify the 15-character GSTIN." }, { status: 400 });
  }
  if (next.gstEnabled && next.registrationType === "regular" && !next.gstin) {
    return NextResponse.json({ error: "GSTIN is required for a regular GST registration." }, { status: 400 });
  }
  if (next.pincode && !/^[0-9]{6}$/.test(next.pincode)) {
    return NextResponse.json({ error: "PIN code must contain 6 digits." }, { status: 400 });
  }
  if (!next.invoicePrefix) return NextResponse.json({ error: "Invoice prefix is required." }, { status: 400 });

  await upsert("settings", "gst_settings", { ...next, id: "gst_settings" });
  return NextResponse.json({ ok: true, settings: next });
}
