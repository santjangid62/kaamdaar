import type { Booking } from "../lib/types";
import type { GstSettings } from "./settings";

type InvoiceItem = { name: string; price: number; quantity?: number; description?: string };

function ascii(value: unknown): string {
  return String(value ?? "")
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/[•·]/g, "-")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}
function money(value: number): string {
  return `INR ${Math.max(0, value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function bookingInvoiceNumber(booking: Pick<Booking, "id" | "paidAt" | "completedAt" | "createdAt">, settings?: Pick<GstSettings, "invoicePrefix" | "invoiceNumberFormat">): string {
  const timestamp = booking.paidAt ?? booking.completedAt ?? booking.createdAt;
  const date = new Date(timestamp);
  const month = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  const suffix = booking.id.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase().padStart(8, "0");
  const template = settings?.invoiceNumberFormat || "{PREFIX}/{YYYYMM}/{SEQUENCE}";
  return template.replaceAll("{PREFIX}", settings?.invoicePrefix || "KDM").replaceAll("{YYYYMM}", month).replaceAll("{SEQUENCE}", suffix);
}

/** Small dependency-free PDF invoice; values are sourced from Admin GST Settings. */
export function createBookingInvoicePdf(booking: Booking, customerName: string, settings: GstSettings): Uint8Array {
  const items: InvoiceItem[] = booking.serviceItems?.length
    ? booking.serviceItems
    : [{ name: booking.serviceName, price: booking.amount, quantity: 1 }];
  const subtotal = Math.max(0, Number(booking.amount) || 0);
  const gstRate = settings.gstEnabled ? Math.max(0, Number(settings.gstRate) || 0) : 0;
  const gstAmount = Math.round(subtotal * gstRate) / 100;
  const total = Math.round((subtotal + gstAmount) * 100) / 100;
  const date = new Date(booking.paidAt ?? booking.completedAt ?? booking.createdAt);
  const invoiceNo = bookingInvoiceNumber(booking, settings);
  const seller = settings.legalName || settings.tradeName || "Kaamdaar";
  const lines: string[] = [
    seller, settings.gstEnabled ? "TAX INVOICE" : "SERVICE INVOICE",
    settings.addressLine1, settings.addressLine2,
    [settings.city, settings.state, settings.pincode].filter(Boolean).join(", "),
    settings.gstin ? `GSTIN: ${settings.gstin}` : "",
    settings.sacCode ? `SAC: ${settings.sacCode}` : "",
    "", `Invoice No.: ${invoiceNo}`, `Invoice Date: ${date.toLocaleDateString("en-IN")}`,
    `Booking Ref.: ${booking.id}`, `Customer: ${customerName || "Customer"}`,
    `Provider: ${booking.providerName || "Assigned professional"}`,
    `Service Address: ${booking.address?.line1 ?? ""}, ${booking.address?.city ?? ""} ${booking.address?.pincode ?? ""}`,
    "", "SERVICE DETAILS", "------------------------------------------------------------------",
  ];
  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity ?? 1));
    lines.push(ascii(item.name).slice(0, 48));
    lines.push(`  Qty: ${qty}                                      ${money(Math.max(0, Number(item.price) || 0))}`);
    if (item.description) lines.push(`  ${ascii(item.description).slice(0, 70)}`);
  }
  lines.push(
    "------------------------------------------------------------------", `Taxable Value:                              ${money(subtotal)}`,
    `GST @ ${gstRate}%:                                  ${money(gstAmount)}`,
    "------------------------------------------------------------------", `TOTAL INVOICE VALUE:                        ${money(total)}`, "",
    `Payment Method: ${String(booking.paymentMethod ?? "Not recorded").toUpperCase()}`,
    `Payment Status: ${String(booking.paymentStatus ?? "unpaid").toUpperCase()}`,
    settings.invoiceTerms, settings.invoiceFooter, "This is a computer-generated invoice.",
  );
  const stream = ["BT", "/F1 18 Tf", "50 790 Td", `(${ascii(lines[0])}) Tj`, "/F1 10 Tf",
    ...lines.slice(1).flatMap(line => ["0 -15 Td", `(${ascii(line)}) Tj`]), "ET"].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(new TextEncoder().encode(pdf).length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
