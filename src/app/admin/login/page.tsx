import { AlertTriangle, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { BRAND_ASSETS } from "@/config/home-assets";
import { sanitizeAdminNextPath } from "@/lib/admin/security";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Login Administrativo",
};

interface AdminLoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const resolvedSearchParams = await searchParams;
  const rawNext = Array.isArray(resolvedSearchParams.next)
    ? resolvedSearchParams.next[0]
    : resolvedSearchParams.next;
  const safeNext = sanitizeAdminNextPath(rawNext);

  const authResult = await getVerifiedAdmin();
  if (authResult.ok) {
    redirect(safeNext);
  }

  const isUnconfigured = authResult.reason === "unconfigured";
  const isAuthenticatedWithoutAdminRole = authResult.reason === "not_admin";

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F5F6FA] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link
            href="/"
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6A00FF]"
          >
            <Image
              src={BRAND_ASSETS.logo.principal}
              alt="VarejoMix"
              width={168}
              height={42}
              className="h-10 w-auto"
              priority
            />
          </Link>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#6A00FF]/20 bg-[#6A00FF]/8 px-3 py-1 text-xs font-semibold text-[#6A00FF]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Acesso Restrito de Operadores
          </span>
        </div>

        <div className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[#0B0F2D]">
            Painel Administrativo
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Autentique-se com sua conta cadastrada no Supabase Auth e autorizada em{" "}
            <code className="rounded bg-[#F5F6FA] px-1.5 py-0.5 font-mono text-xs text-[#0B0F2D]">
              public.admin_users
            </code>
            .
          </p>

          {isUnconfigured ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-[10px] border border-[#FF7A00]/40 bg-[#FF7A00]/10 p-3.5 text-sm text-[#0B0F2D]"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#FF7A00]"
                aria-hidden="true"
              />
              <span>
                As variáveis públicas do Supabase não estão configuradas neste ambiente.
              </span>
            </div>
          ) : null}

          {isAuthenticatedWithoutAdminRole ? (
            <div
              role="alert"
              className="mt-5 space-y-3 rounded-[10px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <p className="font-semibold">
                Sessão atual sem permissão administrativa ativa.
              </p>
              <p className="text-xs leading-relaxed text-amber-900">
                Encerre a sessão atual antes de entrar com um operador autorizado ou
                solicite o vínculo administrativo à equipe responsável.
              </p>
              <AdminLogoutButton label="Encerrar sessão atual" />
            </div>
          ) : null}

          <div className="mt-6">
            <AdminLoginForm nextPath={safeNext} disabled={isUnconfigured} />
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            Não há auto-cadastro administrativo.{" "}
            <Link
              href="/"
              className="font-semibold text-[#6A00FF] hover:underline focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
            >
              Voltar para a loja
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
