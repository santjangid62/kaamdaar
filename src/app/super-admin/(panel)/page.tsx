import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isSuperAuthed } from "../../../lib/super-admin/auth";
import SuperAdminDashboard from "../../../components/super-admin/SuperAdminDashboard";

export const instant = false;

export default async function SuperAdminPage() {
  await connection();
  if (!(await isSuperAuthed())) redirect("/super-admin/login");
  return <SuperAdminDashboard />;
}