/** Guarded Super Admin panel: requires the signed session cookie, else → login. */
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isSuperAuthed } from "../../../lib/super-admin/auth";
import SuperAdminShell from "../../../components/super-admin/SuperAdminShell";

export const instant = false;

export default async function SuperAdminPanelLayout({ children }: { children: React.ReactNode }) {
  await connection();
  if (!(await isSuperAuthed())) redirect("/super-admin/login");
  return <SuperAdminShell>{children}</SuperAdminShell>;
}
