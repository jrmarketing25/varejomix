import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { ADMIN_ROLE_LABELS } from "@/lib/admin/rbac";
import type { AdminRole } from "@/lib/admin/roles";
import { AdminLogoutButton } from "./AdminLogoutButton";

interface AdminAccessDeniedProps {
  reason: "not_admin" | "forbidden_role";
  userEmail?: string | null;
  currentRole?: AdminRole;
  requiredRoles?: readonly AdminRole[];
}

export function AdminAccessDenied({
  reason,
  userEmail,
  currentRole,
  requiredRoles,
}: AdminAccessDeniedProps) {
  const isNotAdmin = reason === "not_admin";

  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-[14px] border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF7A00]/12 text-[#FF7A00]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>

        <p className="text-xs font-semibold tracking-wider text-[#FF7A00] uppercase">
          Acesso restrito • HTTP 403
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B0F2D]">
          {isNotAdmin
            ? "Conta sem vínculo administrativo"
            : "Permissão insuficiente para este módulo"}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {isNotAdmin
            ? "Sua sessão no Supabase Auth é válida, porém este usuário não possui registro ativo na tabela public.admin_users. O acesso ao painel administrativo foi bloqueado no servidor."
            : "Seu perfil administrativo ativo não possui autorização RBAC para acessar esta área."}
        </p>

        <dl className="mt-5 space-y-2 rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4 text-xs text-slate-700">
          {userEmail ? (
            <div className="flex items-center justify-between gap-4">
              <dt className="font-medium text-slate-500">Conta autenticada</dt>
              <dd className="font-mono font-medium text-[#0B0F2D]">{userEmail}</dd>
            </div>
          ) : null}
          {currentRole ? (
            <div className="flex items-center justify-between gap-4">
              <dt className="font-medium text-slate-500">Perfil atual</dt>
              <dd className="font-semibold text-[#6A00FF]">
                {ADMIN_ROLE_LABELS[currentRole]} ({currentRole})
              </dd>
            </div>
          ) : null}
          {requiredRoles && requiredRoles.length > 0 ? (
            <div className="flex items-center justify-between gap-4">
              <dt className="font-medium text-slate-500">Perfis autorizados</dt>
              <dd className="text-right font-medium text-[#0B0F2D]">
                {requiredRoles.map((role) => ADMIN_ROLE_LABELS[role]).join(", ")}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {isNotAdmin ? (
            <AdminLogoutButton label="Encerrar sessão" />
          ) : (
            <Link
              href="/admin"
              className="inline-flex items-center justify-center rounded-[10px] bg-[#6A00FF] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
            >
              Voltar para Visão Geral
            </Link>
          )}
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-[10px] border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B0F2D] transition-colors hover:bg-[#F5F6FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
          >
            Ir para a Loja
          </Link>
        </div>
      </div>
    </div>
  );
}
