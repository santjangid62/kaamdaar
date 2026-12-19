/**
 * GET /api/admin/gst-report?period=monthly|quarterly|annual&format=csv|xls|pdf
 * CA-ready GST summary export from paid invoices.
 */
import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";
import { gstSummary, type MonthlyGstRow } from "../../../../lib/billing";
import type { Booking } from "../../../../lib/types";

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function tableRows(rows: MonthlyGstRow[]): Array<Array<string | number>> {
  const header = ["Period", "Invoices", "Taxable Amount", "CGST", "SGST", "Total GST", "Grand Total"];
  const body = rows.map((r) => [r.period, r.invoices, r.taxableAmount.toFixed(2), r.cgst.toFixed(2), r.sgst.toFixed(2), r.totalGst.toFixed(2), r.grandTotal.toFixed(2)]);
  const totals = rows.reduce(
    (acc, r) => ({
      invoices: acc.invoices + r.invoices,
      taxable: acc.taxable + r.taxableAmount,
      cgst: acc.cgst + r.cgst,
      sgst: acc.sgst + r.sgst,
      gst: acc.gst + r.totalGst,
      grand: acc.grand + r.grandTotal,
    }),
    { invoices: 0, taxable: 0, cgst: 0, sgst: 0, gst: 0, grand: 0 },
  );
  body.push(["TOTAL", totals.invoices, totals.taxable.toFixed(2), totals.cgst.toFixed(2), totals.sgst.toFixed(2), totals.gst.toFixed(2), totals.grand.toFixed(2)]);
  return [header, ...body];
}

function ascii(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function makePdf(rows: Array<Array<string | number>>, title: string): Uint8Array {
  const width = 14;
  const lines = [title, ""];
  for (const row of rows) {
    lines.push(row.map((cell, i) => {
      const text = String(cell);
      return i === 0 ? text.slice(0, 16).padEnd(18) : text.padStart(width);
    }).join(" "));
  }
  lines.push("", "Computer-generated GST report — Kaamdaar");
  const stream = [
    "BT", "/F1 11 Tf", "30 800 Td", `(${ascii(lines[0])}) Tj`, "/F1 8 Tf",
    ...lines.slice(1).flatMap((line) => ["0 -14 Td", `(${ascii(line)}) Tj`]), "ET",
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

export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const url = new URL(req.url);
  const periodRaw = String(url.searchParams.get("period") ?? "monthly").toLowerCase();
  const period = periodRaw === "quarterly" || periodRaw === "annual" ? periodRaw : "monthly";
  const format = String(url.searchParams.get("format") ?? "csv").toLowerCase();
  const bookings = await all<Booking>("bookings");
  const rows = gstSummary(bookings, period);
  const table = tableRows(rows);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `Kaamdaar-GST-${period}-${stamp}`;

  if (format === "pdf") {
    const pdf = makePdf(table, `KAAMDAAR GST REPORT (${period.toUpperCase()}) — ${stamp}`);
    return new NextResponse(Uint8Array.from(pdf).buffer, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  if (format === "xls" || format === "excel" || format === "xlsx") {
    const esc = (v: string | number) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>` +
      `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
      `<Worksheet ss:Name="GST"><Table>` +
      table.map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${esc(cell)}</Data></Cell>`).join("")}</Row>`).join("") +
      `</Table></Worksheet></Workbook>`;
    return new NextResponse(xml, {
      headers: { "Content-Type": "application/vnd.ms-excel", "Content-Disposition": `attachment; filename="${base}.xls"`, "Cache-Control": "no-store" },
    });
  }
  const csv = table.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"`, "Cache-Control": "no-store" },
  });
}
