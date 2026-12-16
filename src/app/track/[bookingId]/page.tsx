import { connection } from "next/server";
import TrackPageClient from "./TrackPageClient";

export const instant = false;

export default async function TrackPage() {
  await connection();
  return <TrackPageClient />;
}
