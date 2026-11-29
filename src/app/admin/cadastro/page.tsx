import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminBootstrapForm } from "@/components/admin/AdminBootstrapForm";
import { BRAND_ASSETS } from "@/config/home-assets";
import { getVerifiedAdmin } from "@/lib/supabase/admin-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cadastro Administrativo Inicial",
};

export default async function AdminBootstrapPage() {
  // Não revela publicamente se já existem administradores cadastrados;
  // redireciona apenas se o próprio visitante já possuir sessão admin ativa.
  const authResult = await getVerifiedAdmin();
  if (authResult.ok) {
    redirect("/admin");
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F5F6FA] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-7 flex flex-col items-center text-center">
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
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#FF7A00]/30 bg-[#FF7A00]/10 px-3 py-1 text-xs font-semibold text-[#B35300]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Inicialização Segura da Loja
          </span>
        </div>

        <div className="rounded-[14px] border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[#0B0F2D]">
            Cadastro do Proprietário
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Disponível exclusivamente durante a configuração inicial autorizada via
            chave única de instalação no servidor.
          </p>

          <div className="mt-6">
            <AdminBootstrapForm />
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            Já possui operador cadastrado?{" "}
            <Link
              href="/admin/login"
              className="font-semibold text-[#6A00FF] hover:underline focus-visible:outline-2 focus-visible:outline-[#6A00FF]"
            >
              Ir para o login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
