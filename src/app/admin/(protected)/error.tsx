"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";

interface AdminErrorProps {
  reset: () => void;
}

export default function AdminError({ reset }: AdminErrorProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[14px] border border-slate-200 bg-white p-7 shadow-sm">
        <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="font-display text-xl font-bold text-[#0B0F2D]">
          Não foi possível carregar esta área
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Ocorreu uma falha inesperada no processamento da página administrativa. Tente
          novamente ou retorne à visão geral.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-[10px] bg-[#6A00FF] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5800D6] focus-visible:outline-2 focus-visible:outline-[#FF7A00]"
          >
            Tentar novamente
          </button>
          <Link
            href="/admin"
            className="rounded-[10px] border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0B0F2D] transition-colors hover:bg-[#F5F6FA]"
          >
            Visão Geral
          </Link>
        </div>
      </div>
    </div>
  );
}
