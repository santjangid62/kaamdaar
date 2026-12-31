import { connection } from "next/server";
import TrackPageClient from "./TrackPageClient";


export default async function TrackPage() {
  await connection();
  return <TrackPageClient />;
}
