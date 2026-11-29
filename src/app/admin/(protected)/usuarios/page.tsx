import type { Metadata } from "next";
import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import type { AdminRole } from "@/lib/admin/roles";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { getVerifiedUser } from "@/lib/supabase/auth";
import { listAdminOperators } from "@/services/admin-users.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Usuários Administrativos",
};

export default async function AdminUsuariosPage() {
  const requiredRoles: readonly AdminRole[] = ["admin"];
  const authResult = await getVerifiedAdmin(requiredRoles);

  if (!authResult.ok) {
    const user = await getVerifiedUser();
    let currentRole: AdminRole | undefined;
    if (authResult.reason === "forbidden_role") {
      const anyAdmin = await getVerifiedAdmin();
      if (anyAdmin.ok) {
        currentRole = anyAdmin.admin.role;
      }
    }

    return (
      <AdminAccessDenied
        reason={authResult.reason === "forbidden_role" ? "forbidden_role" : "not_admin"}
        userEmail={user?.email ?? null}
        currentRole={currentRole}
        requiredRoles={requiredRoles}
      />
    );
  }

  const operatorsResult = await listAdminOperators();

  return (
    <AdminUsersManager
      operators={operatorsResult.ok ? operatorsResult.operators : null}
      unavailableMessage={operatorsResult.ok ? null : operatorsResult.message}
    />
  );
}
