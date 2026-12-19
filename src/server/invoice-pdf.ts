import type { Booking } from "../lib/types";
import { bookingBill } from "../lib/billing";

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
  return `INR ${Math.max(0, Math.round(value)).toLocaleString("en-IN")}`;
}

/** Small dependency-free PDF invoice; Helvetica keeps the document portable. */
export function createBookingInvoicePdf(
  booking: Booking,
  customerName: string,
): Uint8Array {
  const lines: string[] = [
    "KAAMDAAR - SERVICE INVOICE",
    "Har kaam Turant",
    "",
    `Invoice No: ${booking.invoiceNumber ?? booking.id}`,
    `Booking Ref: ${booking.id}`,
    `Date: ${new Date(booking.paidAt ?? booking.completedAt ?? booking.createdAt).toLocaleDateString("en-IN")}`,
    `Customer: ${customerName || "Customer"}`,
    `Provider: ${booking.providerName || "Assigned professional"}`,
    booking.deliveryMode === "online"
      ? `Session: Online video class${booking.notes ? ` (${booking.notes.slice(0, 80)})` : ""}`
      : `Service address: ${booking.address?.line1 ?? ""}, ${booking.address?.city ?? ""} ${booking.address?.pincode ?? ""}`,
    "",
    "DESCRIPTION                                      QTY       AMOUNT",
    "------------------------------------------------------------------",
  ];
  const items: InvoiceItem[] = booking.serviceItems?.length
    ? booking.serviceItems
    : [{ name: booking.serviceName, price: booking.amount, quantity: 1 }];
  for (const item of items) {
    const name = ascii(item.name).slice(0, 44).padEnd(46, " ");
    const qty = String(Math.max(1, Number(item.quantity ?? 1))).padStart(3, " ");
    lines.push(`${name} ${qty}   ${money(Number(item.price) || 0)}`);
    if (item.description) lines.push(`  ${ascii(item.description).slice(0, 70)}`);
  }
  const bill = bookingBill(booking);
  const gstRate = booking.taxableAmount && Number(booking.totalGst) > 0
    ? Math.round(((Number(booking.cgst ?? 0) + Number(booking.sgst ?? 0)) * 100) / Math.max(1, Number(booking.taxableAmount)) * 10) / 10
    : 0;
  lines.push(
    "------------------------------------------------------------------",
    `Service amount (subtotal): ${money(bill.subtotal)}`,
  );
  if (bill.discount > 0) {
    lines.push(`Coupon discount${booking.couponCode ? ` (${booking.couponCode})` : ""}: -${money(bill.discount)}`);
  }
  lines.push(
    `Taxable amount: ${money(bill.taxableAmount)}`,
  );
  if (bill.totalGst > 0) {
    const cgstRate = gstRate > 0 ? gstRate / 2 : 0;
    lines.push(
      `CGST (${cgstRate}%): ${money(bill.cgst)}`,
      `SGST (${cgstRate}%): ${money(bill.sgst)}`,
      `Total GST (${gstRate}%): ${money(bill.totalGst)}`,
    );
  }
  lines.push(
    `GRAND TOTAL PAYABLE: ${money(bill.grandTotal)}`,
    `Payment method: ${String(booking.paymentMethod ?? "Not recorded").toUpperCase()}`,
    `Payment status: ${String(booking.paymentStatus ?? "unpaid").toUpperCase()}`,
    "",
    "Thank you for choosing Kaamdaar.",
    "This is a computer-generated service invoice.",
  );

  const stream = [
    "BT",
    "/F1 16 Tf",
    "50 790 Td",
    `(${ascii(lines[0])}) Tj`,
    "/F1 9 Tf",
    ...lines.slice(1).flatMap((line) => ["0 -16 Td", `(${ascii(line)}) Tj`]),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
