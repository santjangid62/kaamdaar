import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isSuperAuthed } from "../../../../lib/super-admin/auth";
import SuperAdminAdmins from "../../../../components/super-admin/SuperAdminAdmins";

export const instant = false;

export default async function SuperAdminAdminsPage() {
  await connection();
  if (!(await isSuperAuthed())) redirect("/super-admin/login");
  return <SuperAdminAdmins />;
}