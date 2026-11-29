import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { AdminModulePlaceholder } from "@/components/admin/AdminModulePlaceholder";
import { getVerifiedAdmin, type AdminRole } from "@/lib/supabase/admin-auth";
import { getVerifiedUser } from "@/lib/supabase/auth";

interface AdminPlannedModulePageProps {
  title: string;
  description: string;
  allowedRoles: readonly AdminRole[];
  databaseReadiness: string;
  nextPhaseSummary: string;
}

export async function AdminPlannedModulePage({
  title,
  description,
  allowedRoles,
  databaseReadiness,
  nextPhaseSummary,
}: AdminPlannedModulePageProps) {
  const authResult = await getVerifiedAdmin(allowedRoles);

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
        requiredRoles={allowedRoles}
      />
    );
  }

  return (
    <AdminModulePlaceholder
      title={title}
      description={description}
      allowedRoles={allowedRoles}
      databaseReadiness={databaseReadiness}
      nextPhaseSummary={nextPhaseSummary}
    />
  );
}
