import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { AdminShell } from "@/components/admin/AdminShell";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";
import { getVerifiedUser } from "@/lib/supabase/auth";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const authResult = await getVerifiedAdmin();

  if (!authResult.ok) {
    if (authResult.reason === "unconfigured") {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F5F6FA] p-6">
          <div className="max-w-md rounded-[14px] border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="font-display text-xl font-bold text-[#0B0F2D]">
              Painel temporariamente indisponível
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Configuração pública do Supabase ausente no servidor.
            </p>
          </div>
        </div>
      );
    }

    if (authResult.reason === "unauthenticated") {
      redirect("/admin/login");
    }

    const user = await getVerifiedUser();
    return (
      <div className="min-h-screen bg-[#F5F6FA]">
        <AdminAccessDenied reason="not_admin" userEmail={user?.email ?? null} />
      </div>
    );
  }

  return <AdminShell admin={authResult.admin}>{children}</AdminShell>;
}
