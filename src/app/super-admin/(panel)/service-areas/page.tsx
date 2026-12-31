import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isSuperAuthed } from "../../../../lib/super-admin/auth";
import SuperAdminServiceAreas from "../../../../components/super-admin/SuperAdminServiceAreas";


export default async function SuperAdminServiceAreasPage() {
  await connection();
  if (!(await isSuperAuthed())) redirect("/super-admin/login");
  return <SuperAdminServiceAreas />;
}
