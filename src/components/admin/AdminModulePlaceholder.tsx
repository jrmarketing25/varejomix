import { Clock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ADMIN_ROLE_LABELS } from "@/lib/admin/rbac";
import type { AdminRole } from "@/lib/admin/roles";

interface AdminModulePlaceholderProps {
  title: string;
  description: string;
  allowedRoles: readonly AdminRole[];
  databaseReadiness: string;
  nextPhaseSummary: string;
}

export function AdminModulePlaceholder({
  title,
  description,
  allowedRoles,
  databaseReadiness,
  nextPhaseSummary,
}: AdminModulePlaceholderProps) {
  return (
    <section className="space-y-6">
      <div className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF7A00]/30 bg-[#FF7A00]/10 px-3 py-1 text-xs font-semibold text-[#B35300]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Módulo preparado • Operações em etapa posterior
            </span>
            <h2 className="font-display text-xl font-bold text-[#0B0F2D] sm:text-2xl">
              {title}
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#0B0F2D] uppercase">
              <ShieldCheck className="h-4 w-4 text-[#6A00FF]" aria-hidden="true" />
              Controle de Acesso (RBAC)
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Perfis autorizados nesta rota:{" "}
              <span className="font-semibold text-[#0B0F2D]">
                {allowedRoles.map((role) => ADMIN_ROLE_LABELS[role]).join(", ")}
              </span>
              .
            </p>
          </div>

          <div className="rounded-[10px] border border-slate-200 bg-[#F5F6FA] p-4">
            <h3 className="text-xs font-semibold tracking-wider text-[#0B0F2D] uppercase">
              Estado Real no Banco
            </h3>
            <p className="mt-2 text-sm text-slate-600">{databaseReadiness}</p>
          </div>
        </div>

        <div className="mt-5 rounded-[10px] border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          <p className="font-medium text-[#0B0F2D]">Indisponibilidade intencional nesta fase</p>
          <p className="mt-1">{nextPhaseSummary}</p>
        </div>

        <div className="mt-6">
          <Link
            href="/admin"
            className="inline-flex items-center justify-center rounded-[10px] bg-[#6A00FF] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
          >
            Voltar para Visão Geral
          </Link>
        </div>
      </div>
    </section>
  );
}
