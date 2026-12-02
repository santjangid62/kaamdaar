import { NextResponse } from "next/server";
import { ready, searchPostalLocationsByPinCode } from "../../../../server/db";

export async function GET(request: Request) {
  const pinCode = new URL(request.url).searchParams.get("pinCode")?.trim() ?? "";
  if (!/^\\d{6}$/.test(pinCode)) {
    return NextResponse.json({ error: "A valid six-digit PIN code is required" }, { status: 422 });
  }
  await ready();
  const locations = await searchPostalLocationsByPinCode(pinCode, 100);
  return NextResponse.json({ pinCode, count: locations.length, locations });
}
