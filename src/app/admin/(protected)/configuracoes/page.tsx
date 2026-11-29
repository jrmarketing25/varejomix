import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { AdminAccessDenied } from "@/components/admin/AdminAccessDenied";
import { ADMIN_ROLE_LABELS, getRoleCapabilities } from "@/lib/admin/rbac";
import { isSupabaseConfigured } from "@/lib/env";
import { getVerifiedAdmin, type AdminRole } from "@/lib/supabase/admin-auth";
import { getVerifiedUser } from "@/lib/supabase/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Configurações",
};

export default async function AdminConfiguracoesPage() {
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

  const publicConfigured = isSupabaseConfigured();
  const hasServerServiceRole = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
  const capabilities = getRoleCapabilities(authResult.admin.role);

  return (
    <div className="space-y-6">
      <section className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#6A00FF]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold text-[#0B0F2D]">
            Configurações de Segurança e Integração
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-slate-600">
          Diagnóstico somente leitura do ambiente administrativo. Nenhuma chave ou
          credencial sensível é exibida nesta tela.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                API Pública Supabase
              </span>
              <CheckCircle2
                className={`h-4 w-4 ${
                  publicConfigured ? "text-emerald-600" : "text-rose-600"
                }`}
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-sm font-semibold text-[#0B0F2D]">
              {publicConfigured ? "Configurada e ativa" : "Não configurada"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Sessões SSR gerenciadas via cookies HTTP (`@supabase/ssr`) com validação
              server-side por `getUser()`.
            </p>
          </div>

          <div className="rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Credencial Server-Only
              </span>
              {hasServerServiceRole ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-[#FF7A00]" aria-hidden="true" />
              )}
            </div>
            <p className="mt-2 text-sm font-semibold text-[#0B0F2D]">
              {hasServerServiceRole
                ? "Disponível apenas no servidor"
                : "Ainda não configurada neste ambiente"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Necessária apenas no servidor para consultas internas protegidas (como
              produtos não publicados e saldos de estoque).
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-[10px] border border-slate-200 bg-white p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0B0F2D]">
            <Lock className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
            MFA e E-mail Transacional (GoTrue Self-Hosted)
          </h3>
          <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            <li>
              Expiração de JWT configurada no GoTrue em{" "}
              <code className="font-mono text-[#0B0F2D]">3600s</code> com renovação por
              middleware.
            </li>
            <li>
              SMTP atual da instância usa container placeholder (`supabase-mail`);
              configurar SMTP real antes de fluxos de recuperação de senha em produção.
            </li>
            <li>
              MFA TOTP (autenticador em 2 fatores) exige fluxo explícito de enrollment e
              verificação AAL2 em etapa futura antes de habilitar operadores em produção.
            </li>
          </ul>
        </div>

        <div className="mt-6 rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Operador Atual ({ADMIN_ROLE_LABELS[authResult.admin.role]})
          </p>
          <p className="mt-1 text-sm font-medium text-[#0B0F2D]">
            {authResult.admin.email ?? authResult.admin.userId}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {capabilities.map((cap) => (
              <span
                key={cap}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-[#0B0F2D]"
              >
                {cap}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
