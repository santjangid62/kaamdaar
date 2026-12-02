/** Settings lookups used by API routes (defaults match DB_DESIGN.md). */
import { get, ready } from "./db";

export type GstSettings = {
  legalName: string; tradeName: string; gstin: string;
  registrationType: "regular" | "composition" | "unregistered";
  gstEnabled: boolean; gstRate: number; sacCode: string; serviceDescription: string;
  addressLine1: string; addressLine2: string; city: string; state: string; stateCode: string; pincode: string;
  invoicePrefix: string; invoiceNumberFormat: string; financialYearStartMonth: number;
  invoiceTerms: string; invoiceFooter: string;
};

export const DEFAULT_GST_SETTINGS: GstSettings = {
  legalName: "", tradeName: "Kaamdaar", gstin: "",
  registrationType: "unregistered", gstEnabled: true, gstRate: 5,
  sacCode: "", serviceDescription: "Home services",
  addressLine1: "", addressLine2: "", city: "", state: "Rajasthan", stateCode: "08", pincode: "",
  invoicePrefix: "KDM", invoiceNumberFormat: "{PREFIX}/{YYYYMM}/{SEQUENCE}",
  financialYearStartMonth: 4, invoiceTerms: "", invoiceFooter: "Thank you for choosing Kaamdaar.",
};

export async function gstSettings(): Promise<GstSettings> {
  await ready();
  const saved = await get<Partial<GstSettings>>("settings", "gst_settings");
  return { ...DEFAULT_GST_SETTINGS, ...(saved ?? {}) };
}

export async function commissionRate(): Promise<number> {
  await ready();
  const row = await get<{ value: string }>("settings", "commission_rate");
  const value = Number(row?.value ?? "10");
  return Number.isFinite(value) && value > 0 ? value : 10;
}

export async function minWallet(): Promise<number> {
  await ready();
  const row = await get<{ value: string }>("settings", "min_wallet");
  const value = Number(row?.value ?? "200");
  return Number.isFinite(value) && value >= 0 ? value : 200;
}
