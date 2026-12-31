import { connection } from "next/server";
import ProvidersPageClient from "./ProvidersPageClient";


export default async function ProvidersPage() {
  await connection();
  return <ProvidersPageClient />;
}
