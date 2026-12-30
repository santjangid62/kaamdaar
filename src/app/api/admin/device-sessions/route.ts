/**
 * Admin device sessions — list where customer/provider app accounts are
 * logged in, with device, location and login details, and revoke a session.
 */
import { NextResponse } from "next/server";
import { all, patch, ready } from "../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import { recordAudit } from "../../../../server/audit";
import type { DeviceSessionRecord } from "../../../../server/device-sessions";
import type { Provider, User } from "../../../../lib/types";

function fmt(ts?: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export async function GET() {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "customers")) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const [sessions, users, providers] = await Promise.all([
    all<DeviceSessionRecord>("deviceSessions"),
    all<User & { firstName?: string; lastName?: string }>("users"),
    all<Provider>("providers"),
  ]);
  const now = Date.now();
  const rows = sessions.map((s) => {
    const user = s.role === "customer" ? users.find((u) => u.id === s.accountId) : undefined;
    const provider = s.role === "provider" ? providers.find((p) => p.id === s.accountId) : undefined;
    const name = user
      ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.phone || s.phone
      : provider?.name || s.phone;
    const lastActivity = Number(s.lastSeenAt ?? s.loginAt ?? 0);
    const recentlyActive = lastActivity > 0 && now - lastActivity <= 24 * 60 * 60 * 1000;
    const active = !s.revokedAt && Number(s.expiresAt ?? 0) > now && recentlyActive;
    const status = s.revokedAt
      ? "Logged out"
      : Number(s.expiresAt ?? 0) <= now
        ? "Expired"
        : !recentlyActive
          ? "Inactive"
          : "Active";
    const location = s.locationLabel ||
      (Number.isFinite(s.latitude) && Number.isFinite(s.longitude)
        ? `${Number(s.latitude).toFixed(4)}, ${Number(s.longitude).toFixed(4)}`
        : "—");
    const deviceId = s.deviceId ? `${s.deviceId.slice(0, 8)}…${s.deviceId.slice(-4)}` : "—";
    return {
      id: s.id,
      name,
      phone: s.phone,
      role: s.role === "customer" ? "Customer" : "Provider",
      deviceName: s.deviceName || "Unknown device",
      deviceId,
      location,
      loginAt: fmt(s.loginAt),
      lastSeenAt: fmt(s.lastSeenAt),
      expiresAt: fmt(s.expiresAt),
      status,
      active,
      _sort: Number(s.lastSeenAt ?? 0),
    };
  }).sort((a, b) => Number(b.active) - Number(a.active) || b._sort - a._sort)
    .map(({ _sort, ...row }) => { void _sort; return row; });

  return NextResponse.json({
    rows,
    kpis: {
      active: rows.filter((r) => r.active).length,
      customers: rows.filter((r) => r.role === "Customer" && r.active).length,
      providers: rows.filter((r) => r.role === "Provider" && r.active).length,
      total: rows.length,
    },
  });
}

export async function DELETE(req: Request) {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "customers")) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  let body: { id?: string };
  try {
    body = (await req.json()) as { id?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const id = String(body.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Session id is required" }, { status: 400 });
  const row = await patch("deviceSessions", id, { revokedAt: Date.now() });
  if (!row) return NextResponse.json({ error: "Session not found" }, { status: 404 });
  await recordAudit({
    action: "status_changed", module: "deviceSessions",
    title: "Device session revoked by admin", description: id, reference: id, severity: "warning",
  });
  return NextResponse.json({ ok: true });
}
